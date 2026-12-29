/**
 * Convites de parceiro (F30/F31) contra um Postgres de verdade.
 *
 * Só roda com BOT_FLOW_TEST_DB apontando para um banco descartável já migrado
 * e com os seeds (o `bun test` comum pula este arquivo). Exemplo:
 *
 *   BOT_FLOW_TEST_DB=creditamos_bottest DB_USER=bottest DB_PASSWORD=bottest \
 *     bun test src/modules/invites/services/invites.db.test.ts
 */
import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { type EntityManager, MikroORM } from '@mikro-orm/postgresql';
import mikroOrmConfig from '../../../mikro-orm.config';
import { Client } from '../../clients/entities/client.entity';
import { ClientClass } from '../../clients/entities/client-class.entity';
import { ClientGroup } from '../../clients/entities/client-group.entity';
import { ClientProductLine } from '../../clients/entities/client-product-line.entity';
import { ClientSubclass } from '../../clients/entities/client-subclass.entity';
import { ClientSubgroup } from '../../clients/entities/client-subgroup.entity';
import { ClientsService } from '../../clients/services/clients.service';
import { PartnersService } from '../../clients/services/partners.service';
import { ProductLinesService } from '../../clients/services/product-lines.service';
import { Lead } from '../../leads/lead.entity';
import { LeadsService } from '../../leads/services/leads.service';
import { ProductSubclass } from '../../products/entities/product-subclass.entity';
import { InvitesService } from './invites.service';

const CONSENT: string = JSON.stringify([
  { name: 'aceite_privacidade', label: 'Li e aceito a Política de Privacidade', value: 'Sim' },
]);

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

/** WhatsApp de mentira: guarda o que seria enviado. */
const sentMessages: { phone: string; text: string }[] = [];
const fakeWhatsapp = {
  sendMessage: async (phone: string, text: string): Promise<boolean> => {
    sentMessages.push({ phone, text });
    return true;
  },
};

function services(em: EntityManager) {
  const clients = new ClientsService(
    em.getRepository(Client),
    em.getRepository(ClientClass),
    em.getRepository(ClientSubclass),
    em.getRepository(ClientGroup),
    em.getRepository(ClientSubgroup),
    em,
  );
  // biome-ignore lint/suspicious/noExplicitAny: só o sendMessage é usado
  const invites = new InvitesService(em, clients, new ProductLinesService(em), fakeWhatsapp as any);
  // biome-ignore lint/suspicious/noExplicitAny: sem arquivos, o storage não é usado
  const leads = new LeadsService(em.getRepository(Lead) as any, {} as any, em, invites);
  return { invites, leads };
}

suite('partner invites (Postgres)', () => {
  let orm: MikroORM;
  const clientIds: string[] = [];
  const leadIds: string[] = [];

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
    for (const id of leadIds) await conn.execute('DELETE FROM leads WHERE id = ?', [id]);
    for (const id of clientIds) {
      await conn.execute('DELETE FROM partner_invite_links WHERE partner_id = ?', [id]);
      await conn.execute('DELETE FROM client_product_lines WHERE client_id = ?', [id]);
    }
    for (const id of [...clientIds].reverse()) {
      await conn.execute('UPDATE clients SET master_agent_id = NULL WHERE id = ?', [id]);
    }
    for (const id of [...clientIds].reverse()) {
      await conn.execute('DELETE FROM clients WHERE id = ?', [id]);
    }
    await orm.close();
  });

  it('renews the link, counts opens and signups, and approves the signup as partner', async () => {
    const em = orm.em.fork();
    const partnerClass = await em.findOneOrFail(ClientClass, { code: '2' });
    const representativeType = await em.findOneOrFail(ClientSubclass, { code: '1.10' });
    const consultantType = await em.findOneOrFail(ClientSubclass, { code: '1.1' });
    const cdc = await em.findOneOrFail(ProductSubclass, { code: '1.1' });

    const representative: Client = Client.create({
      code: `T${unique()}`,
      personType: 'INDIVIDUAL',
      documentNumber: cpf(`6${unique().slice(-7)}1`),
      name: `F30 Representante ${unique()}`,
      phone: `5511${unique()}8`,
      class: partnerClass,
      subclass: representativeType,
    });
    em.persist(representative);
    em.persist(ClientProductLine.create(representative, cdc));
    clientIds.push(representative.id);
    await em.flush();

    const { invites, leads } = services(orm.em.fork());

    const first = await invites.renew(representative.id, 'Equipe');
    expect(first.generated).toBe(1);
    const oldToken: string = first.current?.token ?? '';
    const second = await invites.renew(representative.id, 'Equipe');
    expect(second.generated).toBe(2);
    expect(second.current?.token).not.toBe(oldToken);
    expect(second.versions[1]).toMatchObject({ status: 'REVOKED', createdBy: 'Equipe' });
    const token: string = second.current?.token ?? '';

    expect(await invites.open(token, 'Mozilla/5.0')).toEqual({
      status: 'ACTIVE',
      inviterName: representative.name,
    });
    await invites.open(token, 'WhatsApp/2.23.20.0');
    expect((await invites.open(oldToken, 'Mozilla/5.0')).status).toBe('EXPIRED');
    await expect(invites.open('nao-existe')).rejects.toThrow('Convite não encontrado');

    const document: string = cpf(`5${unique().slice(-7)}2`);
    await expect(
      leads.create({ kind: 'PARTNER', name: 'Sem aceite', phone: '11987650001', invite: token }),
    ).rejects.toThrow('privacy consent required');
    await expect(
      leads.create({
        kind: 'PARTNER',
        name: 'Velho',
        phone: '11987650000',
        invite: oldToken,
        fields: CONSENT,
      }),
    ).rejects.toThrow('invite expired');
    const lead = await leads.create({
      kind: 'PARTNER',
      name: 'F30 Convidada',
      phone: `119${unique().slice(-7)}1`,
      document,
      person_type: 'INDIVIDUAL',
      invite: token,
      fields: CONSENT,
    });
    leadIds.push(lead.id);

    const listed = await leads.findAll({ inviter: representative.id });
    expect(listed.map((l) => l.id)).toEqual([lead.id]);
    expect(listed[0]).toMatchObject({ invited: true, inviter: { id: representative.id } });
    expect((await leads.findOne(lead.id)).duplicates).toEqual([]);

    const partner = await invites.approvePartner(lead.id, { subclassId: consultantType.id });
    clientIds.push(partner.id);
    expect(partner.masterAgent).toBe(representative.id);
    const lines = await new ProductLinesService(orm.em.fork()).list(partner.id);
    expect(lines.map((l) => l.code)).toEqual(['1.1']);
    await expect(
      invites.approvePartner(lead.id, { subclassId: consultantType.id }),
    ).rejects.toThrow('já virou parceiro');

    const again = await leads.create({
      kind: 'PARTNER',
      name: 'F30 Repetida',
      phone: '11900001111',
      document,
      invite: token,
      fields: CONSENT,
    });
    leadIds.push(again.id);
    const detail = await leads.findOne(again.id);
    expect(detail.duplicates).toMatchObject([
      { id: partner.id, match: 'document', isPartner: true },
    ]);
    await expect(
      invites.approvePartner(again.id, { subclassId: consultantType.id }),
    ).rejects.toThrow('Já existe um cliente');

    const summary = await invites.summary(representative.id);
    expect(summary.totals).toEqual({ opens: 1, expiredOpens: 1, signups: 2, approved: 1 });
    expect(summary.versions[0]).toMatchObject({ opens: 1, signups: 2, approved: 1 });

    const listedPartner = (await new PartnersService(orm.em.fork()).list(true)).find(
      (p) => p.id === representative.id,
    );
    expect(listedPartner).toMatchObject({ inviteSignups: 2, inviteApproved: 1, networkCount: 1 });
  });

  it('F59/F60: approves a Link 1 contact, sends Link 2 and creates the partner when it comes back', async () => {
    const em = orm.em.fork();
    const partnerClass = await em.findOneOrFail(ClientClass, { code: '2' });
    const representativeType = await em.findOneOrFail(ClientSubclass, { code: '1.10' });
    const consultantType = await em.findOneOrFail(ClientSubclass, { code: '1.1' });
    const cdc = await em.findOneOrFail(ProductSubclass, { code: '1.1' });
    const representative: Client = Client.create({
      code: `T${unique()}`,
      personType: 'INDIVIDUAL',
      documentNumber: cpf(`7${unique().slice(-7)}1`),
      name: `F60 Representante ${unique()}`,
      phone: `5511${unique()}7`,
      class: partnerClass,
      subclass: representativeType,
    });
    em.persist(representative);
    em.persist(ClientProductLine.create(representative, cdc));
    clientIds.push(representative.id);
    await em.flush();

    const { invites, leads } = services(orm.em.fork());
    const token: string = (await invites.renew(representative.id, 'Equipe')).current?.token ?? '';
    const phone: string = `119${unique().slice(-7)}4`;
    const lead = await leads.create({
      kind: 'PARTNER',
      name: 'Maria Link Um',
      phone,
      person_type: 'INDIVIDUAL',
      invite: token,
      fields: CONSENT,
    });
    leadIds.push(lead.id);

    const approval = await invites.approve(lead.id, { subclassId: consultantType.id }, 'Equipe');
    expect(approval.client).toBeNull();
    expect(approval.registration).toMatchObject({ sent: true });
    expect(approval.registration?.url).toContain('/cadastro/');
    expect(sentMessages.at(-1)).toMatchObject({ phone });
    expect(sentMessages.at(-1)?.text).toContain(approval.registration?.url ?? '?');
    const detail = await leads.findOne(lead.id);
    expect(detail).toMatchObject({ status: 'IN_PROGRESS', client: null });
    expect(detail.registration).toMatchObject({ approvedBy: 'Equipe', completedAt: null });

    // Reenviar troca o código: o link antigo para de valer.
    const firstToken: string = approval.registration?.url?.split('/cadastro/')[1] ?? '';
    const resent = await invites.resendRegistration(lead.id);
    const registration: string = resent.url.split('/cadastro/')[1] ?? '';
    expect(registration).not.toBe(firstToken);
    await expect(leads.openRegistration(firstToken)).rejects.toThrow('registration not found');
    expect(await leads.openRegistration(registration)).toEqual({
      status: 'PENDING',
      firstName: 'Maria',
      personType: 'INDIVIDUAL',
    });

    const otherCnpj = '11222333000181';
    await expect(leads.completeRegistration(registration, { document: otherCnpj })).rejects.toThrow(
      'document must be a CPF',
    );
    await expect(
      leads.completeRegistration(registration, { document: representative.documentNumber }),
    ).rejects.toThrow('document already registered');

    const document: string = cpf(`8${unique().slice(-7)}3`);
    await leads.completeRegistration(registration, {
      document,
      fields: JSON.stringify([{ name: 'banco', label: 'Banco', value: '341 - Itaú' }]),
    });
    const done = await leads.findOne(lead.id);
    expect(done.status).toBe('DONE');
    expect(done.documentNumber).toBe(document);
    expect(done.fields.map((f) => f.name)).toEqual(['aceite_privacidade', 'banco']);
    expect(done.registration?.completedAt).toBeTruthy();
    expect(done.registration?.url).toBeNull();
    const partnerId: string = done.client?.id ?? '';
    clientIds.push(partnerId);
    const partner = await orm.em
      .fork()
      .findOneOrFail(Client, { id: partnerId }, { populate: ['subclass'] });
    expect(partner.subclass?.id).toBe(consultantType.id);
    expect(partner.masterAgent?.id).toBe(representative.id);
    expect(partner.name).toBe('Maria Link Um');
    const lines = await new ProductLinesService(orm.em.fork()).list(partnerId);
    expect(lines.map((l) => l.code)).toEqual(['1.1']);
    expect(sentMessages.at(-1)?.text).toContain('cadastro de parceiro na Creditamos está completo');

    expect((await leads.openRegistration(registration)).status).toBe('DONE');
    await expect(leads.completeRegistration(registration, { document })).rejects.toThrow(
      'registration already completed',
    );
    await expect(invites.resendRegistration(lead.id)).rejects.toThrow('não está aguardando');
    expect((await invites.summary(representative.id)).totals.approved).toBe(1);
  });

  it('keeps one Creditamos link without inviter', async () => {
    const { invites, leads } = services(orm.em.fork());
    const summary = await invites.renew(null, 'Equipe');
    const token: string = summary.current?.token ?? '';
    expect(await invites.open(token, 'Mozilla/5.0')).toEqual({
      status: 'ACTIVE',
      inviterName: null,
    });
    const lead = await leads.create({
      kind: 'PARTNER',
      name: 'F31 Convidado',
      phone: `119${unique().slice(-7)}3`,
      invite: token,
      fields: CONSENT,
    });
    leadIds.push(lead.id);
    const fromCreditamos = await leads.findAll({ inviter: 'creditamos' });
    expect(fromCreditamos.find((l) => l.id === lead.id)).toMatchObject({
      invited: true,
      inviter: null,
    });
    expect((await invites.summary(null)).current?.signups).toBe(1);
  });
});
