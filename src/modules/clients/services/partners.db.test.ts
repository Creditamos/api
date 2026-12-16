/**
 * Tela de Parceiros (F29) contra um Postgres de verdade.
 *
 * Só roda com BOT_FLOW_TEST_DB apontando para um banco descartável já migrado
 * e com os seeds (o `bun test` comum pula este arquivo). Exemplo:
 *
 *   BOT_FLOW_TEST_DB=creditamos_bottest DB_USER=bottest DB_PASSWORD=bottest \
 *     bun test src/modules/clients/services/partners.db.test.ts
 */
import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { MikroORM } from '@mikro-orm/postgresql';
import mikroOrmConfig from '../../../mikro-orm.config';
import { Money } from '../../../value-objects/money.vo';
import { ProductSubclass } from '../../products/entities/product-subclass.entity';
import { CreditProposal } from '../../proposals/entities/credit-proposal.entity';
import { Client } from '../entities/client.entity';
import { ClientClass } from '../entities/client-class.entity';
import { ClientProductLine } from '../entities/client-product-line.entity';
import { ClientSubclass } from '../entities/client-subclass.entity';
import { PartnersService } from './partners.service';

const DB: string | undefined = process.env.BOT_FLOW_TEST_DB;
const suite = DB ? describe : describe.skip;

async function loadEntities(): Promise<unknown[]> {
  const root: string = new URL('../../../', import.meta.url).pathname;
  const entities: unknown[] = [];
  for await (const file of new Bun.Glob('**/*.entity.ts').scan(root)) {
    const mod: Record<string, unknown> = await import(`${root}${file}`);
    for (const value of Object.values(mod)) {
      if (typeof value === 'function' && /^class /.test(String(value))) entities.push(value);
    }
  }
  return entities;
}

function cpf(base: string): string {
  const digits: number[] = base.split('').map(Number);
  for (const size of [9, 10]) {
    const sum: number = digits.slice(0, size).reduce((acc, d, i) => acc + d * (size + 1 - i), 0);
    const rest: number = (sum * 10) % 11;
    digits.push(rest === 10 ? 0 : rest);
  }
  return digits.join('');
}

let seq: number = Math.floor(Math.random() * 1_000_000);
function unique(): string {
  seq += 1;
  return String(seq).padStart(7, '0');
}

suite('partners (Postgres)', () => {
  let orm: MikroORM;
  const clientIds: string[] = [];

  beforeAll(async () => {
    orm = await MikroORM.init({
      ...mikroOrmConfig,
      dbName: DB,
      debug: false,
      entities: (await loadEntities()) as never[],
    });
  });

  afterAll(async () => {
    const conn = orm.em.getConnection();
    for (const id of clientIds) {
      await conn.execute('DELETE FROM credit_proposals WHERE client_id = ? OR partner_id = ?', [
        id,
        id,
      ]);
    }
    for (const id of [...clientIds].reverse()) {
      await conn.execute('UPDATE clients SET master_agent_id = NULL WHERE id = ?', [id]);
    }
    for (const id of clientIds) await conn.execute('DELETE FROM clients WHERE id = ?', [id]);
    await orm.close();
  });

  it('lists partners with type, representative, products, network and indications', async () => {
    const em = orm.em.fork();
    const partnerClass = await em.findOneOrFail(ClientClass, { code: '2' });
    const consumer = await em.findOneOrFail(ClientClass, { code: '1' });
    const representativeType = await em.findOneOrFail(ClientSubclass, { code: '1.10' });
    const consultantType = await em.findOneOrFail(ClientSubclass, { code: '1.1' });
    const cdc = await em.findOneOrFail(ProductSubclass, { code: '1.1' });

    const make = (name: string, props: Partial<Client> = {}): Client => {
      const client: Client = Client.create({
        code: `T${unique()}`,
        personType: 'INDIVIDUAL',
        documentNumber: cpf(`7${unique().slice(-7)}1`),
        name,
        phone: `5511${unique()}9`,
        class: partnerClass,
      });
      Object.assign(client, props);
      em.persist(client);
      clientIds.push(client.id);
      return client;
    };
    const tag: string = unique();
    const representative: Client = make(`F29 Representante ${tag}`, {
      subclass: representativeType,
    });
    const first: Client = make(`F29 Parceira A ${tag}`, {
      subclass: consultantType,
      masterAgent: representative,
    });
    make(`F29 Parceiro B ${tag}`, { masterAgent: representative });
    make(`F29 Parceiro inativo ${tag}`, { masterAgent: representative, isActive: false });
    // Cliente indicado pelo bot: aponta para o parceiro, mas não é da rede.
    const indicated: Client = make(`F29 Cliente indicado ${tag}`, {
      class: consumer,
      masterAgent: first,
    });
    em.persist(ClientProductLine.create(first, cdc));
    const recent: CreditProposal = CreditProposal.create({
      client: indicated,
      partner: first,
      requestedAmount: Money.create('30000'),
      status: 'REVIEW',
    });
    const old: CreditProposal = CreditProposal.create({
      client: indicated,
      partner: first,
      requestedAmount: Money.create('10000'),
      status: 'CANCELLED',
    });
    old.createdAt = new Date(Date.now() - 70 * 24 * 3600 * 1000);
    em.persist([recent, old]);
    await em.flush();

    const service = new PartnersService(orm.em.fork());
    const all = await service.list(true);
    const byName = (name: string) => all.find((p) => p.name === name);

    expect(all.some((p) => p.name.startsWith('F29 Cliente indicado'))).toBe(false);
    expect(all.some((p) => p.name.startsWith('F29 Parceiro inativo'))).toBe(false);
    expect(byName(`F29 Representante ${tag}`)).toMatchObject({
      type: { code: '1.10', name: 'Parceiro Representante' },
      representative: null,
      networkCount: 2,
      indicationsTotal: 0,
    });
    expect(byName(`F29 Parceira A ${tag}`)).toMatchObject({
      type: { code: '1.1' },
      representative: { id: representative.id, isPartner: true },
      productLines: [{ code: '1.1' }],
      networkCount: 0,
      indicationsTotal: 2,
      indicationsMonth: 1,
    });

    const inactive = await service.list(false);
    expect(inactive.some((p) => p.name === `F29 Parceiro inativo ${tag}`)).toBe(true);
    expect(inactive.some((p) => p.isActive)).toBe(false);

    const indications = await service.indications(first.id);
    expect(indications.map((i) => i.status)).toEqual(['REVIEW', 'CANCELLED']);
    expect(indications[0]).toMatchObject({ clientName: indicated.name, health: false });
    expect((await service.findOne(first.id)).name).toBe(first.name);
  });
});
