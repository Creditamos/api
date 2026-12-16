/**
 * F39: proposta criada pelo painel com o WhatsApp do responsável manda o link
 * de aceite e por isso nasce aguardando o aceite (antes nascia PENDING e a
 * página de aceite não deixava o cliente decidir).
 *
 * Só roda com BOT_FLOW_TEST_DB apontando para um banco descartável já migrado:
 *
 *   BOT_FLOW_TEST_DB=creditamos_bottest DB_USER=bottest DB_PASSWORD=bottest \
 *     bun test src/modules/proposals/services/proposals-create.db.test.ts
 */
import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { MikroORM } from '@mikro-orm/postgresql';
import mikroOrmConfig from '../../../mikro-orm.config';
import { Client } from '../../clients/entities/client.entity';
import { Operator } from '../../operators/entities/operator.entity';
import { Product } from '../../products/entities/product.entity';
import { ProductClass } from '../../products/entities/product-class.entity';
import { CompanySupplier } from '../../suppliers/entities/company-supplier.entity';
import { Supplier } from '../../suppliers/supplier.entity';
import type { WhatsappProvider } from '../../whatsapp/providers/whatsapp.provider';
import { CreditProposal } from '../entities/credit-proposal.entity';
import { ProposalEvent } from '../entities/proposal-event.entity';
import { AcceptanceService } from './acceptance.service';
import { ProposalsService } from './proposals.service';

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

/** CPF válido a partir de 9 dígitos. */
function cpf(base: string): string {
  const digits: number[] = base.split('').map(Number);
  for (let round = 0; round < 2; round += 1) {
    const size: number = digits.length;
    const sum: number = digits.reduce((acc, d, i) => acc + d * (size + 1 - i), 0);
    const rest: number = sum % 11;
    digits.push(rest < 2 ? 0 : 11 - rest);
  }
  return digits.join('');
}

suite('criação de proposta pelo painel (Postgres)', () => {
  let orm: MikroORM;
  const tag: string = String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0');
  const sent: { phone: string; text: string }[] = [];
  const whatsapp = {
    sendMessage: async (phone: string, text: string) => {
      sent.push({ phone, text });
    },
  } as unknown as WhatsappProvider;
  let supplier: Supplier;
  let product: Product;
  let client: Client;

  const service = (): { proposals: ProposalsService; acceptance: AcceptanceService } => {
    const em = orm.em.fork();
    const proposals = new ProposalsService(
      em.getRepository(CreditProposal),
      em.getRepository(Client),
      em.getRepository(Product),
      em.getRepository(CompanySupplier),
      em.getRepository(Supplier),
      em.getRepository(Operator),
      em.getRepository(ProposalEvent),
      whatsapp,
      null as never,
      em,
      null as never,
      null as never,
    );
    const acceptance = new AcceptanceService(
      em.getRepository(CreditProposal),
      em,
      null as never,
      null as never,
    );
    return { proposals, acceptance };
  };

  beforeAll(async () => {
    orm = await MikroORM.init({
      ...mikroOrmConfig,
      dbName: DB,
      debug: false,
      entities: (await loadEntities()) as never[],
    });
    const em = orm.em.fork();
    const productClass: ProductClass = await em.findOneOrFail(ProductClass, { isActive: true });
    supplier = Supplier.create({ code: `9${tag}`, name: `Banco F39 ${tag}` });
    product = Product.create({
      supplier,
      class: productClass,
      code: `F39${tag}`,
      name: `Produto F39 ${tag}`,
      clientTypes: ['INDIVIDUAL'],
    });
    client = Client.create({
      code: `F39${tag}`,
      personType: 'INDIVIDUAL',
      documentNumber: cpf(`7${tag}12`),
      name: `Cliente F39 ${tag}`,
      phone: '5511955554444',
    });
    await em.persist([supplier, product, client]).flush();
  });

  afterAll(async () => {
    const conn = orm.em.getConnection();
    await conn.execute(
      'DELETE FROM proposal_events WHERE proposal_id IN (SELECT id FROM credit_proposals WHERE client_id = ?)',
      [client.id],
    );
    await conn.execute('DELETE FROM credit_proposals WHERE client_id = ?', [client.id]);
    await conn.execute('DELETE FROM clients WHERE id = ?', [client.id]);
    await conn.execute('DELETE FROM products WHERE id = ?', [product.id]);
    await conn.execute('DELETE FROM suppliers WHERE id = ?', [supplier.id]);
    await orm.close();
  });

  const base = () => ({
    client_document: client.documentNumber,
    product_id: product.id,
    requested_amount: 1000,
    accepted_term: true,
  });

  it('com o WhatsApp do responsável, nasce aguardando o aceite e o cliente pode decidir', async () => {
    const { proposals, acceptance } = service();
    sent.length = 0;
    const created = await proposals.create({
      ...base(),
      responsible_name: 'Cliente F39',
      responsible_phone: '11955554444',
    });
    expect(created.status).toBe('AWAITING_ACCEPTANCE');
    expect(sent).toHaveLength(1);
    const token: string = created.acceptanceToken ?? '';
    expect(sent[0]?.text).toContain(token);
    const summary = await acceptance.getByToken(token);
    expect(summary?.status).toBe('AWAITING_ACCEPTANCE');
  });

  it('sem o WhatsApp do responsável, nenhum link sai e a proposta fica pendente', async () => {
    const { proposals } = service();
    sent.length = 0;
    const created = await proposals.create(base());
    expect(created.status).toBe('PENDING');
    expect(created.acceptanceToken ?? null).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it('status pedido explicitamente continua valendo', async () => {
    const { proposals } = service();
    const created = await proposals.create({
      ...base(),
      status: 'PENDING',
      responsible_phone: '11955554444',
    });
    expect(created.status).toBe('PENDING');
  });
});
