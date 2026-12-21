/**
 * F17: a proposta passa pelos bancos na ordem da linha, contra um Postgres de verdade.
 *
 * Só roda com BOT_FLOW_TEST_DB apontando para um banco descartável já migrado
 * e com os seeds (o `bun test` comum pula este arquivo). Exemplo:
 *
 *   BOT_FLOW_TEST_DB=creditamos_bottest DB_USER=bottest DB_PASSWORD=bottest \
 *     bun test src/modules/bank-routing/bank-routing.db.test.ts
 *
 * Cada teste cria a própria linha de produto, bancos, operadores e clientes,
 * e apaga tudo no fim.
 */
import { BotSession } from '../bot-flow/entities/bot-session.entity';
import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { MikroORM } from '@mikro-orm/postgresql';
import { settleAfterResponse } from '../../common/utils/after-response';
import mikroOrmConfig from '../../mikro-orm.config';
import { Money } from '../../value-objects/money.vo';
import { ProposalStatusEnum } from '../../value-objects/proposal-status.vo';
import { BotFlowService } from '../bot-flow/services/bot-flow.service';
import type { CnpjLookupService } from '../bot-flow/services/cnpj-lookup.service';
import { Client } from '../clients/entities/client.entity';
import { Operator } from '../operators/entities/operator.entity';
import { OperatorAreaCode } from '../operators/entities/operator-area-code.entity';
import { OperatorProduct } from '../operators/entities/operator-product.entity';
import { OperatorRoutingService } from '../operators/services/operator-routing.service';
import { Product, type ProductClientType } from '../products/entities/product.entity';
import { ProductClass } from '../products/entities/product-class.entity';
import { ProductSubclass } from '../products/entities/product-subclass.entity';
import { ProductsService } from '../products/services/products.service';
import { CreditProposal } from '../proposals/entities/credit-proposal.entity';
import { OperatorTermAcceptance } from '../proposals/entities/operator-term-acceptance.entity';
import { ProposalBankAttempt } from '../proposals/entities/proposal-bank-attempt.entity';
import { ProposalEvent } from '../proposals/entities/proposal-event.entity';
import { EvidenceService } from '../proposals/services/evidence.service';
import { OperatorAcceptanceService } from '../proposals/services/operator-acceptance.service';
import { OperatorAssignmentService } from '../proposals/services/operator-assignment.service';
import { ProposalsService } from '../proposals/services/proposals.service';
import type { StorageService } from '../storage/storage.service';
import { CompanySupplier } from '../suppliers/entities/company-supplier.entity';
import { Supplier } from '../suppliers/supplier.entity';
import type { WhatsappProvider } from '../whatsapp/providers/whatsapp.provider';
import { BankRoutingService } from './bank-routing.service';

const DB: string | undefined = process.env.BOT_FLOW_TEST_DB;
const suite = DB ? describe : describe.skip;

async function loadEntities(): Promise<unknown[]> {
  const root: string = new URL('../../', import.meta.url).pathname;
  const entities: unknown[] = [];
  for await (const file of new Bun.Glob('**/*.entity.ts').scan(root)) {
    const mod: Record<string, unknown> = await import(`${root}${file}`);
    for (const value of Object.values(mod)) {
      if (typeof value === 'function' && /^class /.test(String(value))) entities.push(value);
    }
  }
  return entities;
}

/** CPF ou CNPJ válido a partir da base (9 ou 12 dígitos). */
function document(base: string): string {
  const digits: number[] = base.split('').map(Number);
  const cnpj: boolean = digits.length === 12;
  for (let round = 0; round < 2; round += 1) {
    const size: number = digits.length;
    const weights: number[] = cnpj
      ? Array.from({ length: size }, (_, i) => ((size - i - 1) % 8) + 2)
      : Array.from({ length: size }, (_, i) => size + 1 - i);
    const sum: number = digits.reduce((acc, d, i) => acc + d * weights[i], 0);
    const rest: number = sum % 11;
    digits.push(cnpj ? (rest < 2 ? 0 : 11 - rest) : rest < 2 ? 0 : 11 - rest);
  }
  return digits.join('');
}

let seq: number = Math.floor(Math.random() * 1_000_000);
function unique(): string {
  seq += 1;
  return String(seq).padStart(7, '0');
}

suite('bank routing (Postgres)', () => {
  let orm: MikroORM;
  const supplierIds: string[] = [];
  const clientIds: string[] = [];
  const lineIds: string[] = [];
  const botPhones: string[] = [];
  const sent: { phone: string; text: string }[] = [];
  const whatsapp = {
    sendMessage: async (phone: string, text: string) => {
      sent.push({ phone, text });
    },
  } as unknown as WhatsappProvider;

  const assignment = (): OperatorAssignmentService =>
    new OperatorAssignmentService(
      orm.em.fork(),
      new BankRoutingService(new OperatorRoutingService()),
      whatsapp,
    );

  const newBot = (): BotFlowService =>
    new BotFlowService(
      orm.em.fork(),
      whatsapp,
      { lookup: async () => ({ status: 'unavailable' }) } as unknown as CnpjLookupService,
      new BankRoutingService(new OperatorRoutingService()),
      storage,
    );

  /** PNG de 1×1, como a página manda a assinatura desenhada. */
  const PNG: string =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const storage = {
    saveSignature: async (_png: Buffer, ownerId: string) => ({
      url: '',
      key: `signatures/${ownerId}/teste.png`,
      mimeType: 'image/png',
      size: 1,
    }),
    readSignature: async () => new Uint8Array([1]),
  } as unknown as StorageService;

  const operatorTerms = (bot: BotFlowService = newBot()): OperatorAcceptanceService =>
    new OperatorAcceptanceService(
      orm.em.fork(),
      storage,
      new BankRoutingService(new OperatorRoutingService()),
      assignment(),
      bot,
    );

  /** Link em aberto do operador para a proposta (o que o bot mandou). */
  async function pendingTerm(
    proposalId: string,
    operatorId: string,
  ): Promise<OperatorTermAcceptance> {
    return orm.em
      .fork()
      .findOneOrFail(
        OperatorTermAcceptance,
        { proposal: proposalId, operator: operatorId, status: 'PENDING' },
        { orderBy: { createdAt: 'DESC' } },
      );
  }

  /** F21: o operador confirma o termo na página (assinatura nova ou a salva). */
  async function sign(
    proposalId: string,
    operatorId: string,
    options: { saved?: boolean; bot?: BotFlowService } = {},
  ): Promise<string> {
    const term: OperatorTermAcceptance = await pendingTerm(proposalId, operatorId);
    const result = await operatorTerms(options.bot).decide(
      term.token,
      'approve',
      options.saved
        ? { useSavedSignature: true, termVersion: 'operador-teste' }
        : { signature: PNG, termVersion: 'operador-teste' },
      { ip: '10.0.0.1', userAgent: 'teste' },
    );
    await settleAfterResponse();
    return result.outcome;
  }

  /** Mesmo telefone, com ou sem o 55 (o bot responde no formato canônico). */
  const samePhone = (a: string, b: string): boolean =>
    a.replace(/^55/, '') === b.replace(/^55/, '');

  async function line(): Promise<ProductSubclass> {
    const em = orm.em.fork();
    const productClass: ProductClass = await em.findOneOrFail(ProductClass, { code: '1' });
    const created: ProductSubclass = ProductSubclass.create({
      class: productClass,
      code: `T${unique()}`,
      name: 'Linha de teste',
    });
    await em.persist(created).flush();
    lineIds.push(created.id);
    return created;
  }

  /**
   * Banco com um produto na linha, na posição dada. `operator` cria um
   * operador do produto com telefone (ou nenhum, com `false`).
   */
  async function bank(
    subclass: ProductSubclass,
    priority: number,
    options: { clientTypes?: ProductClientType[]; operator?: boolean } = {},
  ): Promise<{ supplier: Supplier; product: Product; operator: Operator | null }> {
    const em = orm.em.fork();
    const tag: string = unique();
    const supplier: Supplier = Supplier.create({ code: `T${tag}`, name: `Banco ${tag}` });
    const product: Product = Product.create({
      supplier,
      class: em.getReference(
        ProductClass,
        (await em.findOneOrFail(ProductClass, { code: '1' })).id,
      ),
      subclass: em.getReference(ProductSubclass, subclass.id),
      code: 'CDC',
      name: `CDC ${tag}`,
      clientTypes: options.clientTypes ?? ['INDIVIDUAL', 'CORPORATE'],
    });
    product.linePriority = priority;
    em.persist([supplier, product]);
    let operator: Operator | null = null;
    if (options.operator !== false) {
      operator = Operator.create({
        supplier,
        code: `OP${tag}`,
        fullName: `Operador ${tag}`,
        cpf: document(`9${tag}1`),
        phone: `55119${tag}0`,
      });
      em.persist(operator);
      em.persist(OperatorProduct.create(operator, product));
      em.persist(OperatorAreaCode.create(operator, '11'));
    }
    await em.flush();
    supplierIds.push(supplier.id);
    return { supplier, product, operator };
  }

  async function proposal(
    subclass: ProductSubclass,
    personType: 'INDIVIDUAL' | 'CORPORATE' = 'INDIVIDUAL',
    options: { partnerPhone?: string } = {},
  ): Promise<CreditProposal> {
    const em = orm.em.fork();
    const tag: string = unique();
    const partner: Client | undefined = options.partnerPhone
      ? Client.create({
          code: `P${tag}`,
          personType: 'INDIVIDUAL',
          documentNumber: document(`7${tag}0`),
          name: 'Pedro Parceiro',
          phone: options.partnerPhone,
        })
      : undefined;
    if (partner) em.persist(partner);
    const owner: Client = Client.create({
      code: `T${tag}`,
      personType,
      documentNumber: personType === 'CORPORATE' ? document(`9${tag}0001`) : document(`8${tag}0`),
      name: `Cliente ${tag}`,
      phone: '5511955554444',
    });
    em.persist(owner);
    const created: CreditProposal = CreditProposal.create({
      client: owner,
      productSubclass: em.getReference(ProductSubclass, subclass.id),
      requestedAmount: Money.create('50000'),
      status: 'SUBMITTED',
      partner,
    });
    em.persist(created);
    await em.flush();
    clientIds.push(owner.id);
    if (partner) clientIds.push(partner.id);
    return created;
  }

  async function attempts(proposalId: string): Promise<ProposalBankAttempt[]> {
    return orm.em
      .fork()
      .find(
        ProposalBankAttempt,
        { proposal: proposalId },
        { populate: ['supplier'], orderBy: { sentAt: 'ASC', id: 'ASC' } },
      );
  }

  async function reload(proposalId: string): Promise<CreditProposal> {
    return orm.em.fork().findOneOrFail(CreditProposal, { id: proposalId });
  }

  async function eventTypes(proposalId: string): Promise<string[]> {
    const events = await orm.em
      .fork()
      .find(ProposalEvent, { proposal: proposalId }, { orderBy: { createdAt: 'ASC' } });
    return events.map((event) => event.type);
  }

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
      await conn.execute(
        'DELETE FROM proposal_events WHERE proposal_id IN (SELECT id FROM credit_proposals WHERE client_id = ?)',
        [id],
      );
      await conn.execute(
        'DELETE FROM proposal_bank_attempts WHERE proposal_id IN (SELECT id FROM credit_proposals WHERE client_id = ?)',
        [id],
      );
      await conn.execute(
        'DELETE FROM operator_term_acceptances WHERE proposal_id IN (SELECT id FROM credit_proposals WHERE client_id = ?)',
        [id],
      );
      await conn.execute('DELETE FROM credit_proposals WHERE client_id = ?', [id]);
      await conn.execute('DELETE FROM clients WHERE id = ?', [id]);
    }
    for (const id of supplierIds) {
      await conn.execute(
        'DELETE FROM operator_products WHERE operator_id IN (SELECT id FROM operators WHERE supplier_id = ?)',
        [id],
      );
      await conn.execute(
        'DELETE FROM operator_area_codes WHERE operator_id IN (SELECT id FROM operators WHERE supplier_id = ?)',
        [id],
      );
      await conn.execute('DELETE FROM operators WHERE supplier_id = ?', [id]);
      await conn.execute('DELETE FROM products WHERE supplier_id = ?', [id]);
      await conn.execute('DELETE FROM suppliers WHERE id = ?', [id]);
    }
    for (const id of lineIds)
      await conn.execute('DELETE FROM product_subclasses WHERE id = ?', [id]);
    await orm.close();
  });

  it('sends the accepted proposal to the first bank of the line', async () => {
    const subclass = await line();
    const first = await bank(subclass, 1);
    await bank(subclass, 2);
    const created = await proposal(subclass);
    sent.length = 0;

    await assignment().forwardById(created.id);

    const saved = await reload(created.id);
    expect(saved.status).toBe('AWAITING_OPERATOR');
    expect(saved.supplier?.id).toBe(first.supplier.id);
    expect(saved.operator?.id).toBe(first.operator?.id);
    const list = await attempts(created.id);
    expect(list.map((a) => [a.supplier.id, a.decision])).toEqual([[first.supplier.id, 'PENDING']]);
    expect((await eventTypes(created.id)).sort()).toEqual([
      'BANK_SENT',
      'OPERATOR_ASSIGNED',
      'OPERATOR_TERM_SENT',
    ]);
    // F21: o operador recebe só o resumo e o link do termo, sem o nome do cliente.
    expect(sent.map((m) => m.phone)).toEqual([first.operator?.phone ?? '']);
    expect(sent[0].text).toContain('/aceite-operador/');
    expect(sent[0].text).not.toContain(created.client.name);
  });

  it('first bank approves: the proposal is approved', async () => {
    const subclass = await line();
    const first = await bank(subclass, 1);
    await bank(subclass, 2);
    const created = await proposal(subclass);
    await assignment().forwardById(created.id);

    expect(
      await assignment().bankDecision(created.id, { decision: 'approve', actor: 'Gestor' }),
    ).toBe('approved');

    expect((await reload(created.id)).status).toBe('APPROVED');
    const list = await attempts(created.id);
    expect(list.map((a) => [a.supplier.id, a.decision])).toEqual([[first.supplier.id, 'APPROVED']]);
  });

  it('first bank rejects with a reason, the second approves', async () => {
    const subclass = await line();
    const first = await bank(subclass, 1);
    const second = await bank(subclass, 2);
    const created = await proposal(subclass);
    await assignment().forwardById(created.id);
    sent.length = 0;

    expect(
      await assignment().bankDecision(created.id, {
        decision: 'reject',
        reason: 'SCORE',
        note: 'score baixo',
        actor: 'Gestor',
      }),
    ).toBe('sent');
    let saved = await reload(created.id);
    expect(saved.status).toBe('AWAITING_OPERATOR');
    expect(saved.supplier?.id).toBe(second.supplier.id);
    expect(saved.operator?.id).toBe(second.operator?.id);
    expect(sent.map((m) => m.phone)).toEqual([second.operator?.phone ?? '']);

    await assignment().bankDecision(created.id, { decision: 'approve' });
    saved = await reload(created.id);
    expect(saved.status).toBe('APPROVED');

    const list = await assignment().bankAttempts(created.id);
    expect(list.map((a) => [a.supplierId, a.decision, a.reasonLabel])).toEqual([
      [first.supplier.id, 'REJECTED', 'Score'],
      [second.supplier.id, 'APPROVED', null],
    ]);
    expect(list[0].note).toBe('score baixo');
  });

  it('every bank rejects: the proposal is rejected', async () => {
    const subclass = await line();
    await bank(subclass, 1);
    await bank(subclass, 2);
    const created = await proposal(subclass);
    await assignment().forwardById(created.id);

    await assignment().bankDecision(created.id, { decision: 'reject', reason: 'INCOME' });
    expect(
      await assignment().bankDecision(created.id, { decision: 'reject', reason: 'BANK_POLICY' }),
    ).toBe('rejected');

    expect((await reload(created.id)).status).toBe('REJECTED');
    const types = await eventTypes(created.id);
    expect(types).toContain('NO_BANK_AVAILABLE');
    // F16: "não aprovada" para o cliente (sem parceiro nesta proposta), sem o motivo.
    const notices = await orm.em
      .fork()
      .find(ProposalEvent, { proposal: created.id, type: 'NOTICE_SENT' });
    expect(notices.map((n) => n.payload?.stage)).toEqual(['NOT_APPROVED']);
    expect(String(notices[0].payload?.text)).not.toContain('Política');
    const last = await orm.em
      .fork()
      .findOneOrFail(ProposalEvent, { proposal: created.id, type: 'NO_BANK_AVAILABLE' });
    expect(last.payload).toMatchObject({ final: true, reason: 'BANK_POLICY' });
  });

  it('skips a bank whose product does not serve the client type', async () => {
    const subclass = await line();
    await bank(subclass, 1, { clientTypes: ['INDIVIDUAL'] });
    const second = await bank(subclass, 2);
    const created = await proposal(subclass, 'CORPORATE');

    await assignment().forwardById(created.id);

    expect((await reload(created.id)).supplier?.id).toBe(second.supplier.id);
  });

  it('skips a bank with nobody to answer (no operator, no default)', async () => {
    const subclass = await line();
    await bank(subclass, 1, { operator: false });
    const second = await bank(subclass, 2);
    const created = await proposal(subclass);

    await assignment().forwardById(created.id);

    expect((await reload(created.id)).supplier?.id).toBe(second.supplier.id);
  });

  it('skips a bank whose operators do not cover the client area code', async () => {
    const subclass = await line();
    await bank(subclass, 1);
    const second = await bank(subclass, 2);
    const em = orm.em.fork();
    // O operador do segundo banco passa a atender também o DDD 85.
    em.persist(OperatorAreaCode.create(em.getReference(Operator, second.operator?.id ?? ''), '85'));
    await em.flush();
    const created = await proposal(subclass);
    await orm.em
      .fork()
      .nativeUpdate(Client, { id: clientIds.at(-1) ?? '' }, { phone: '5585999990000' });

    await assignment().forwardById(created.id);

    expect((await reload(created.id)).supplier?.id).toBe(second.supplier.id);
  });

  it('no bank available: waits without a bank, flagged for the manager', async () => {
    const subclass = await line();
    await bank(subclass, 1, { operator: false });
    const created = await proposal(subclass);

    await assignment().forwardById(created.id);

    const saved = await reload(created.id);
    expect(saved.status).toBe('AWAITING_OPERATOR');
    expect(saved.supplier).toBeFalsy();
    expect(saved.operator).toBeFalsy();
    expect(await eventTypes(created.id)).toEqual(['NO_BANK_AVAILABLE']);
    expect(await attempts(created.id)).toHaveLength(0);
  });

  it('"next bank" closes the silent bank and sends to the next one', async () => {
    const subclass = await line();
    const first = await bank(subclass, 1);
    const second = await bank(subclass, 2);
    const created = await proposal(subclass);
    await assignment().forwardById(created.id);

    expect(await assignment().nextBank(created.id, 'Gestor')).toBe('sent');

    expect((await reload(created.id)).supplier?.id).toBe(second.supplier.id);
    const list = await assignment().bankAttempts(created.id);
    expect(list.map((a) => [a.supplierId, a.decision, a.actor])).toEqual([
      [first.supplier.id, 'NO_RESPONSE', 'Gestor'],
      [second.supplier.id, 'PENDING', null],
    ]);
  });

  it('"choose bank" sends out of order and marks it manual', async () => {
    const subclass = await line();
    const first = await bank(subclass, 1);
    await bank(subclass, 2);
    const third = await bank(subclass, 3);
    const created = await proposal(subclass);
    await assignment().forwardById(created.id);

    expect(await assignment().chooseBank(created.id, third.product.id, 'Gestor')).toBe('sent');

    expect((await reload(created.id)).supplier?.id).toBe(third.supplier.id);
    const list = await assignment().bankAttempts(created.id);
    expect(list.map((a) => [a.supplierId, a.decision, a.manual])).toEqual([
      [first.supplier.id, 'REPLACED', false],
      [third.supplier.id, 'PENDING', true],
    ]);
    await expect(assignment().chooseBank(created.id, third.product.id, 'Gestor')).rejects.toThrow(
      'A proposta já está com este banco',
    );
  });

  it('a proposal that left the analysis cannot be moved between banks', async () => {
    const subclass = await line();
    await bank(subclass, 1);
    const created = await proposal(subclass);
    await assignment().forwardById(created.id);
    await assignment().bankDecision(created.id, { decision: 'approve' });

    await expect(assignment().nextBank(created.id, 'Gestor')).rejects.toThrow(
      'A proposta não está em análise com um banco',
    );
  });

  it('line order: saves the new order and puts a new product at the end', async () => {
    const subclass = await line();
    const a = await bank(subclass, 1);
    const b = await bank(subclass, 2);
    const em = orm.em.fork();
    const products = new ProductsService(
      em.getRepository(Product),
      em.getRepository(ProductClass),
      em.getRepository(ProductSubclass),
      em.getRepository(Supplier),
      em,
    );

    const updated = await products.updateLineOrder(subclass.id, [b.product.id, a.product.id]);
    expect(updated.products.map((p) => [p.id, p.linePriority])).toEqual([
      [b.product.id, 1],
      [a.product.id, 2],
    ]);
    await expect(products.updateLineOrder(subclass.id, [b.product.id])).rejects.toThrow(
      'Envie todos os produtos da linha',
    );

    const productClass = await em.findOneOrFail(ProductClass, { code: '1' });
    const created = await products.create({
      supplier_id: a.supplier.id,
      class_id: productClass.id,
      subclass_id: subclass.id,
      code: 'NOVO',
      name: 'Produto novo',
    });
    expect(created.linePriority).toBe(3);
  });

  it('F41: a deactivated operator leaves the menu at the next message', async () => {
    const subclass = await line();
    const first = await bank(subclass, 1);
    const created = await proposal(subclass);
    await assignment().forwardById(created.id);
    const phone: string = first.operator?.phone ?? '';
    botPhones.push(phone);
    const bot = newBot();
    const say = async (text: string): Promise<string[]> => {
      const before: number = sent.length;
      await bot.handleMessage(phone, text);
      return sent.slice(before).map((message) => message.text);
    };

    expect((await say('oi')).join('\n')).toContain('Propostas aguardando decisão');
    await orm.em
      .fork()
      .nativeUpdate(Operator, { id: first.operator?.id ?? '' }, { isActive: false });

    const replies: string[] = await say('1');
    expect(replies.join('\n')).not.toContain('confirme antes o termo');
    expect(replies.join('\n')).toContain('Não encontramos este número');
    const session = await orm.em.fork().findOne(BotSession, { phone: phone.replace(/^55/, '') });
    expect(session?.currentStep ?? 'IDLE').toBe('IDLE');
  });

  it('operator rejects on WhatsApp with a reason, and the next bank receives it', async () => {
    const subclass = await line();
    const first = await bank(subclass, 1);
    const second = await bank(subclass, 2);
    const created = await proposal(subclass);
    await assignment().forwardById(created.id);
    const phone: string = first.operator?.phone ?? '';
    botPhones.push(phone);
    const bot = newBot();
    const say = async (text: string): Promise<string[]> => {
      const before: number = sent.length;
      await bot.handleMessage(phone, text);
      return sent.slice(before).map((message) => message.text);
    };

    await say('oi');
    expect((await say('1'))[0]).toContain('confirme antes o termo');
    expect(await sign(created.id, first.operator?.id ?? '', { bot })).toBe('accepted');
    expect((await say('6'))[0]).toContain('Qual o motivo da recusa?');
    expect((await say('9'))[0]).toContain('Qual o motivo da recusa?');
    const before: number = sent.length;
    const replies: string[] = await say('2');
    expect(replies[0]).toContain('Recusa registrada (motivo: Renda)');
    expect(replies[0]).toContain('próximo banco');
    expect(sent.slice(before).map((m) => m.phone)).toContain(second.operator?.phone ?? '');

    const saved = await reload(created.id);
    expect(saved.supplier?.id).toBe(second.supplier.id);
    const list = await assignment().bankAttempts(created.id);
    expect(list.map((a) => [a.supplierId, a.decision, a.reason])).toEqual([
      [first.supplier.id, 'REJECTED', 'INCOME'],
      [second.supplier.id, 'PENDING', null],
    ]);
  });

  it('F16: the operator walks every stage on WhatsApp and partner and client are told', async () => {
    const subclass = await line();
    const first = await bank(subclass, 1);
    const second = await bank(subclass, 2);
    const partnerPhone = '5511944443333';
    const clientPhone = '5511955554444';
    const created = await proposal(subclass, 'INDIVIDUAL', { partnerPhone });
    await assignment().forwardById(created.id);

    const phone: string = first.operator?.phone ?? '';
    const secondPhone: string = second.operator?.phone ?? '';
    botPhones.push(phone, secondPhone);
    const bot = newBot();
    const say = async (who: string, text: string) => {
      const before: number = sent.length;
      await bot.handleMessage(who, text);
      return sent.slice(before);
    };
    const signing = async (operatorId: string) => {
      const before: number = sent.length;
      expect(await sign(created.id, operatorId, { bot })).toBe('accepted');
      return sent.slice(before);
    };
    const toOthers = (messages: { phone: string; text: string }[]) =>
      messages.filter((m) => m.phone === partnerPhone || m.phone === clientPhone);

    await say(phone, 'oi');
    expect((await say(phone, '1'))[0].text).toContain('confirme antes o termo');

    // F21: ao confirmar o termo, a proposta vai para "Em análise" e o operador recebe os dados.
    let out = await signing(first.operator?.id ?? '');
    expect(toOthers(out).map((m) => m.phone)).toEqual([partnerPhone, clientPhone]);
    expect(toOthers(out)[0].text).toContain('está em análise');
    expect(toOthers(out)[0].text).not.toContain('Banco');
    const toOperator = out.filter((m) => samePhone(m.phone, phone)).map((m) => m.text);
    expect(toOperator[0]).toContain('Termo confirmado');
    const menu = toOperator[1];
    expect(menu).toContain(created.client.name);
    expect(menu).toContain('6 - Recusar');
    expect(menu).not.toContain('1 - Em análise');
    expect(menu).not.toContain('4 - Contrato enviado');

    // Recusa do primeiro banco: troca de banco, sem aviso ao parceiro nem ao cliente.
    await say(phone, '6');
    const rejected = await say(phone, '1');
    expect(toOthers(rejected)).toHaveLength(0);
    const toSecond = rejected.filter((m) => m.phone === secondPhone);
    expect(toSecond).toHaveLength(1);
    expect(toSecond[0].text).toContain('/aceite-operador/');
    expect(toSecond[0].text).not.toContain(created.client.name);

    // Segundo banco: termo → em análise → documentos → aprovada → contrato → crédito.
    out = await signing(second.operator?.id ?? '');
    expect(toOthers(out)[0].text).toContain('está em análise');

    expect((await say(secondPhone, '2'))[0].text).toContain('Quais documentos');
    out = await say(secondPhone, 'comprovante de renda e CNH');
    expect(toOthers(out)[1].text).toContain(
      'precisamos destes documentos: comprovante de renda e CNH',
    );

    await say(secondPhone, '1');
    await say(secondPhone, '3');
    expect((await say(secondPhone, 'abc'))[0].text).toContain('Valor inválido');
    out = await say(secondPhone, '45.000,00');
    expect(toOthers(out)[0].text).toContain('aprovada no valor de R$ 45.000,00');

    await say(secondPhone, '1');
    out = await say(secondPhone, '4');
    expect(toOthers(out)[1].text).toContain('o contrato da sua solicitação');
    await say(secondPhone, '1');
    out = await say(secondPhone, '5');
    expect(toOthers(out)[0].text).toContain('foi liberado. Obrigado pela indicação!');

    const saved = await reload(created.id);
    expect(saved.status).toBe('CREDIT_RELEASED');
    expect(saved.approvedAmount).toBe('45000.00');
    const list = await assignment().bankAttempts(created.id);
    expect(list.map((a) => a.decision)).toEqual(['REJECTED', 'APPROVED']);
    const notices = await orm.em
      .fork()
      .find(ProposalEvent, { proposal: created.id, type: 'NOTICE_SENT' });
    // Autorização não passa pelo aceite aqui: "em análise" nos dois bancos, mais
    // documentos, aprovada, contrato e crédito, para parceiro e cliente.
    expect(notices).toHaveLength(12);

    // Proposta com crédito liberado sai do menu do operador.
    const finalMenu = out.filter((m) => !toOthers([m]).length).at(-1)?.text ?? '';
    expect(finalMenu).toContain('não tem propostas');
  });

  it('F16: the panel repeats a stage without sending it again', async () => {
    const subclass = await line();
    await bank(subclass, 1);
    const created = await proposal(subclass, 'INDIVIDUAL', { partnerPhone: '5511944443333' });
    await assignment().forwardById(created.id);
    sent.length = 0;

    await assignment().advanceStage(created.id, ProposalStatusEnum.REVIEW, { actor: 'Gestor' });
    expect(sent).toHaveLength(2);
    await assignment().advanceStage(created.id, ProposalStatusEnum.REVIEW, { actor: 'Gestor' });
    expect(sent).toHaveLength(2);
    await expect(
      assignment().advanceStage(created.id, ProposalStatusEnum.CREDIT_RELEASED, {}),
    ).rejects.toThrow();
    await assignment().advanceStage(created.id, ProposalStatusEnum.CANCELLED, { actor: 'Gestor' });
    expect(sent.at(-1)?.text).toContain('foi cancelada');
    const list = await assignment().bankAttempts(created.id);
    expect(list.map((a) => a.decision)).toEqual(['CLOSED']);
  });
  it('F21: client data stays hidden until the operator signs, and the saved signature is reused', async () => {
    const subclass = await line();
    const first = await bank(subclass, 1);
    const operatorId: string = first.operator?.id ?? '';
    const phone: string = first.operator?.phone ?? '';
    botPhones.push(phone);
    const one = await proposal(subclass);
    const two = await proposal(subclass);
    await assignment().forwardById(one.id);
    await assignment().forwardById(two.id);

    const bot = newBot();
    const say = async (text: string): Promise<string[]> => {
      const before: number = sent.length;
      await bot.handleMessage(phone, text);
      return sent
        .slice(before)
        .filter((m) => samePhone(m.phone, phone))
        .map((m) => m.text);
    };

    // Antes do termo: menu sem o nome do cliente, e abrir a proposta manda só o link.
    const menu: string = (await say('oi')).join('\n');
    expect(menu).toContain('termo pendente');
    expect(menu).not.toContain(one.client.name);
    expect(menu).not.toContain(two.client.name);
    const opened: string = (await say('1')).join('\n');
    expect(opened).toContain('/aceite-operador/');
    expect(opened).not.toContain(one.client.name);
    expect(opened).not.toContain('Documento:');
    // O link repetido é o mesmo, enquanto vale.
    const again: string = (await say('1')).join('\n');
    expect(again).toContain((await pendingTerm(one.id, operatorId)).token);

    // A página não mostra dados do cliente.
    const summary = await operatorTerms().getByToken((await pendingTerm(one.id, operatorId)).token);
    expect(summary).toMatchObject({
      status: 'PENDING',
      hasSavedSignature: false,
      value: 'R$ 50.000,00',
    });
    expect(JSON.stringify(summary)).not.toContain(one.client.name);

    // Assinatura salva sem nunca ter assinado: recusada.
    await expect(sign(one.id, operatorId, { saved: true, bot })).rejects.toThrow('Assine');

    expect(await sign(one.id, operatorId, { bot })).toBe('accepted');
    expect((await reload(one.id)).status).toBe('REVIEW');
    const second = await operatorTerms().getByToken((await pendingTerm(two.id, operatorId)).token);
    expect(second?.hasSavedSignature).toBe(true);
    expect(await sign(two.id, operatorId, { saved: true, bot })).toBe('accepted');

    const terms = await orm.em
      .fork()
      .find(OperatorTermAcceptance, { operator: operatorId }, { orderBy: { decidedAt: 'ASC' } });
    expect(terms.map((t) => [t.status, t.signatureSource, t.ip, t.termVersion])).toEqual([
      ['ACCEPTED', 'new', '10.0.0.1', 'operador-teste'],
      ['ACCEPTED', 'saved', '10.0.0.1', 'operador-teste'],
    ]);
    // Link já usado não serve de novo.
    const reused = await operatorTerms().decide(terms[0].token, 'approve', { signature: PNG });
    await settleAfterResponse();
    expect(reused.outcome).toBe('already-accepted');

    // Depois do termo, o menu mostra o cliente e a proposta abre com os dados.
    const unlocked: string = (await say('0')).join('\n');
    expect(unlocked).toContain(one.client.name);
    expect(await eventTypes(one.id)).toContain('OPERATOR_TERM_ACCEPTED');

    // Comprovantes (F10): o termo do operador aparece com a assinatura.
    const em = orm.em.fork();
    const proposals = new ProposalsService(
      em.getRepository(CreditProposal),
      em.getRepository(Client),
      em.getRepository(Product),
      em.getRepository(CompanySupplier),
      em.getRepository(Supplier),
      em.getRepository(Operator),
      em.getRepository(ProposalEvent),
      null as never,
      null as never,
      em,
      null as never,
      null as never,
    );
    const proof = await new EvidenceService(em, proposals, storage).gather(one.id);
    expect(proof?.operators).toHaveLength(1);
    expect(proof?.operators[0]).toMatchObject({
      name: first.operator?.fullName,
      phone,
      ip: '10.0.0.1',
      signatureSource: 'new',
      hasSignature: true,
    });
    const detail = await proposals.findOne(one.id);
    expect((detail as unknown as { operatorTerm: { status: string } }).operatorTerm.status).toBe(
      'ACCEPTED',
    );
  });

  it('F21: links of a former operator and expired links are refused; the new operator signs again', async () => {
    const subclass = await line();
    const first = await bank(subclass, 1);
    const second = await bank(subclass, 2);
    const created = await proposal(subclass, 'INDIVIDUAL', { partnerPhone: '5511944443333' });
    await assignment().forwardById(created.id);
    const firstTerm = await pendingTerm(created.id, first.operator?.id ?? '');

    // Sem resposta: vai ao próximo banco; o link do primeiro operador deixa de valer.
    sent.length = 0;
    await assignment().nextBank(created.id, 'Gestor');
    expect(sent.map((m) => m.phone)).toEqual([second.operator?.phone ?? '']);
    const stale = await operatorTerms().decide(firstTerm.token, 'approve', { signature: PNG });
    await settleAfterResponse();
    expect(stale.outcome).toBe('unavailable');
    expect(await operatorTerms().getByToken(firstTerm.token)).toMatchObject({
      status: 'REVOKED',
      closed: false,
    });

    // Link vencido.
    const secondTerm = await pendingTerm(created.id, second.operator?.id ?? '');
    const em = orm.em.fork();
    await em.nativeUpdate(
      OperatorTermAcceptance,
      { id: secondTerm.id },
      { expiresAt: new Date(Date.now() - 1000) },
    );
    expect((await operatorTerms().getByToken(secondTerm.token))?.status).toBe('EXPIRED');
    const expired = await operatorTerms().decide(secondTerm.token, 'approve', { signature: PNG });
    await settleAfterResponse();
    expect(expired.outcome).toBe('expired');
    expect((await reload(created.id)).status).toBe('AWAITING_OPERATOR');

    // Ao abrir a proposta pelo bot, o operador recebe um link novo.
    const phone: string = second.operator?.phone ?? '';
    botPhones.push(phone);
    const bot = newBot();
    await bot.handleMessage(phone, 'oi');
    sent.length = 0;
    await bot.handleMessage(phone, '1');
    const fresh = await pendingTerm(created.id, second.operator?.id ?? '');
    expect(fresh.id).not.toBe(secondTerm.id);
    expect(sent[0].text).toContain(fresh.token);

    // Troca manual de operador pelo painel: o novo operador assina o termo dele.
    const other = Operator.create({
      supplier: orm.em.fork().getReference(Supplier, second.supplier.id),
      code: `OPX${unique()}`,
      fullName: 'Operador Manual',
      cpf: document(`6${unique().slice(0, 8)}`),
      phone: `55119${unique()}9`,
    });
    await orm.em.fork().persist(other).flush();
    const pem = orm.em.fork();
    const proposals = new ProposalsService(
      pem.getRepository(CreditProposal),
      pem.getRepository(Client),
      pem.getRepository(Product),
      pem.getRepository(CompanySupplier),
      pem.getRepository(Supplier),
      pem.getRepository(Operator),
      pem.getRepository(ProposalEvent),
      null as never,
      null as never,
      pem,
      assignment(),
      null as never,
    );
    sent.length = 0;
    await proposals.updateOperator(created.id, other.id);
    expect(sent.map((m) => m.phone)).toEqual([other.phone ?? '']);
    expect(sent[0].text).toContain('/aceite-operador/');
    const replaced = await operatorTerms().decide(fresh.token, 'approve', { signature: PNG });
    await settleAfterResponse();
    expect(replaced.outcome).toBe('unavailable');

    // O novo operador assina: a proposta vai para "Em análise" com os avisos.
    sent.length = 0;
    expect(await sign(created.id, other.id)).toBe('accepted');
    expect((await reload(created.id)).status).toBe('REVIEW');
    expect(
      sent.some((m) => m.phone === '5511944443333' && m.text.includes('está em análise')),
    ).toBe(true);

    // F41: proposta cancelada: o link diz que ela foi encerrada, não que mudou de operador.
    await assignment().advanceStage(created.id, ProposalStatusEnum.CANCELLED, { actor: 'Gestor' });
    await settleAfterResponse();
    expect(await operatorTerms().getByToken(secondTerm.token)).toMatchObject({ closed: true });
  });

  it('F21: the manager sees an alert when the operator has not signed after 24 h', async () => {
    const subclass = await line();
    const first = await bank(subclass, 1);
    const created = await proposal(subclass);
    await assignment().forwardById(created.id);
    const term = await pendingTerm(created.id, first.operator?.id ?? '');
    const em = orm.em.fork();
    const states = async () =>
      (await import('../proposals/operator-terms/operator-terms')).operatorTermStates(
        orm.em.fork(),
        [await orm.em.fork().findOneOrFail(CreditProposal, { id: created.id })],
      );
    expect((await states()).get(created.id)).toMatchObject({ status: 'PENDING', overdue: false });
    await em.nativeUpdate(
      OperatorTermAcceptance,
      { id: term.id },
      { createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
    );
    expect((await states()).get(created.id)).toMatchObject({ status: 'PENDING', overdue: true });
  });
});
