/**
 * Cadastro de operadores (F05, F06) contra um Postgres de verdade.
 *
 * Só roda com BOT_FLOW_TEST_DB apontando para um banco descartável já migrado
 * e com os seeds (o `bun test` comum pula este arquivo). Exemplo:
 *
 *   BOT_FLOW_TEST_DB=creditamos_bottest DB_USER=bottest DB_PASSWORD=bottest \
 *     bun test src/modules/operators/services/operators.db.test.ts
 *
 * Cada teste cria os próprios bancos, produtos e operadores, e apaga tudo no fim.
 */
import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { MikroORM } from '@mikro-orm/postgresql';
import { settleAfterResponse } from '../../../common/utils/after-response';
import mikroOrmConfig from '../../../mikro-orm.config';
import { Money } from '../../../value-objects/money.vo';
import { BankRoutingService } from '../../bank-routing/bank-routing.service';
import { Client } from '../../clients/entities/client.entity';
import { Product } from '../../products/entities/product.entity';
import { ProductClass } from '../../products/entities/product-class.entity';
import { CreditProposal } from '../../proposals/entities/credit-proposal.entity';
import { ProposalEvent } from '../../proposals/entities/proposal-event.entity';
import { AcceptanceService } from '../../proposals/services/acceptance.service';
import { OperatorAssignmentService } from '../../proposals/services/operator-assignment.service';
import type { StorageService } from '../../storage/storage.service';
import { Supplier } from '../../suppliers/supplier.entity';
import type { WhatsappProvider } from '../../whatsapp/providers/whatsapp.provider';
import { Operator } from '../entities/operator.entity';
import { OperatorRoutingService, type RoutingResult } from './operator-routing.service';
import { OperatorsService } from './operators.service';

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
export function cpf(base: string): string {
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

suite('operators (Postgres)', () => {
  let orm: MikroORM;
  const supplierIds: string[] = [];
  const clientIds: string[] = [];
  const sent: { phone: string; text: string }[] = [];
  const whatsapp = {
    sendMessage: async (phone: string, text: string) => {
      sent.push({ phone, text });
    },
  } as unknown as WhatsappProvider;

  const service = (): OperatorsService => {
    const em = orm.em.fork();
    return new OperatorsService(em.getRepository(Operator), em.getRepository(Supplier), em);
  };

  /** Banco novo com dois produtos. */
  async function bank(): Promise<{ supplier: Supplier; cdc: Product; refin: Product }> {
    const em = orm.em.fork();
    const tag: string = unique();
    const supplier: Supplier = Supplier.create({ code: `T${tag}`, name: `Banco Teste ${tag}` });
    const productClass: ProductClass = await em.findOneOrFail(ProductClass, { code: '1' });
    const cdc: Product = Product.create({
      supplier,
      class: productClass,
      code: 'CDC',
      name: 'CDC',
      clientTypes: ['INDIVIDUAL', 'CORPORATE'],
    });
    const refin: Product = Product.create({
      supplier,
      class: productClass,
      code: 'REFIN',
      name: 'Refinanciamento',
      clientTypes: ['INDIVIDUAL'],
    });
    await em.persist([supplier, cdc, refin]).flush();
    supplierIds.push(supplier.id);
    return { supplier, cdc, refin };
  }

  function operatorInput(supplierId: string, extra: Record<string, unknown> = {}) {
    const tag: string = unique();
    return {
      supplier_id: supplierId,
      code: `OP${tag}`,
      full_name: `Operador ${tag}`,
      cpf: cpf(`9${tag.slice(-7)}1`),
      ...extra,
    };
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
      await conn.execute('DELETE FROM credit_proposals WHERE client_id = ?', [id]);
    }
    for (const id of supplierIds) {
      await conn.execute(
        'DELETE FROM proposal_events WHERE proposal_id IN (SELECT id FROM credit_proposals WHERE supplier_id = ?)',
        [id],
      );
      await conn.execute('DELETE FROM credit_proposals WHERE supplier_id = ?', [id]);
      await conn.execute('DELETE FROM operators WHERE supplier_id = ?', [id]);
      await conn.execute('DELETE FROM products WHERE supplier_id = ?', [id]);
      await conn.execute('DELETE FROM suppliers WHERE id = ?', [id]);
    }
    for (const id of clientIds) await conn.execute('DELETE FROM clients WHERE id = ?', [id]);
    await orm.close();
  });

  it('F05/F06: saves the products, area codes and default flag', async () => {
    const { supplier, cdc } = await bank();
    const created = await service().create(
      operatorInput(supplier.id, {
        product_ids: [cdc.id],
        area_codes: ['19', '11', '11'],
        is_default: true,
      }) as never,
    );

    expect(created.products.map((p) => p.id)).toEqual([cdc.id]);
    expect(created.areaCodes).toEqual(['11', '19']);
    expect(created.isDefault).toBe(true);

    const loaded = await service().findOne(created.id);
    expect(loaded?.areaCodes).toEqual(['11', '19']);
  });

  it('F05: refuses a product from another bank', async () => {
    const { supplier } = await bank();
    const other = await bank();
    await expect(
      service().create(operatorInput(supplier.id, { product_ids: [other.cdc.id] }) as never),
    ).rejects.toThrow('Produto inexistente ou de outro banco.');
  });

  it('F05/F06: replaces products and area codes on update', async () => {
    const { supplier, cdc, refin } = await bank();
    const created = await service().create(
      operatorInput(supplier.id, { product_ids: [cdc.id], area_codes: ['11'] }) as never,
    );

    const updated = await service().update(created.id, {
      product_ids: [refin.id],
      area_codes: ['21', '24'],
    });
    expect(updated?.products.map((p) => p.id)).toEqual([refin.id]);
    expect(updated?.areaCodes).toEqual(['21', '24']);

    // Sem as listas, nada muda.
    const untouched = await service().update(created.id, { full_name: 'Outro Nome' });
    expect(untouched?.products.map((p) => p.id)).toEqual([refin.id]);
    expect(untouched?.areaCodes).toEqual(['21', '24']);
  });

  it('D01: only one default operator per bank', async () => {
    const { supplier } = await bank();
    const first = await service().create(operatorInput(supplier.id, { is_default: true }) as never);
    const second = await service().create(operatorInput(supplier.id) as never);

    await service().update(second.id, { is_default: true });

    expect((await service().findOne(first.id))?.isDefault).toBe(false);
    expect((await service().findOne(second.id))?.isDefault).toBe(true);
  });

  it('changing bank drops the default flag and the old bank products', async () => {
    const a = await bank();
    const b = await bank();
    const created = await service().create(
      operatorInput(a.supplier.id, { product_ids: [a.cdc.id], is_default: true }) as never,
    );

    const moved = await service().update(created.id, { supplier_id: b.supplier.id });
    expect(moved?.supplier?.id).toBe(b.supplier.id);
    expect(moved?.isDefault).toBe(false);
    expect(moved?.products).toEqual([]);
  });

  it('F05: lists operators by product', async () => {
    const { supplier, cdc, refin } = await bank();
    const cdcOperator = await service().create(
      operatorInput(supplier.id, { product_ids: [cdc.id] }) as never,
    );
    await service().create(operatorInput(supplier.id, { product_ids: [refin.id] }) as never);

    const listed = await service().findAll({ productId: cdc.id });
    expect(listed.map((operator) => operator.id)).toEqual([cdcOperator.id]);
  });

  it('F06: coverage shows uncovered area codes and a bank without default', async () => {
    const { supplier, cdc, refin } = await bank();
    await service().create(
      operatorInput(supplier.id, { product_ids: [cdc.id], area_codes: ['11', '19'] }) as never,
    );
    // Operador inativo não cobre nada.
    const inactive = await service().create(
      operatorInput(supplier.id, { product_ids: [refin.id], area_codes: ['21'] }) as never,
    );
    await service().deactivate(inactive.id);

    const entry = (await service().coverage()).find((item) => item.supplier.id === supplier.id);
    expect(entry?.defaultOperator).toBeNull();
    const cdcEntry = entry?.products.find((product) => product.id === cdc.id);
    expect(cdcEntry?.operatorCount).toBe(1);
    expect(cdcEntry?.uncoveredAreaCodes).toHaveLength(65);
    expect(cdcEntry?.uncoveredAreaCodes).not.toContain('11');
    const refinEntry = entry?.products.find((product) => product.id === refin.id);
    expect(refinEntry?.operatorCount).toBe(0);
    expect(refinEntry?.uncoveredAreaCodes).toHaveLength(67);
  });

  // ---------------------------------------------------------------- F07

  async function client(phone: string): Promise<Client> {
    const em = orm.em.fork();
    const tag: string = unique();
    const created: Client = Client.create({
      code: `T${tag}`,
      personType: 'INDIVIDUAL',
      documentNumber: cpf(`7${tag.slice(-7)}2`),
      name: `Cliente ${tag}`,
      phone,
    });
    await em.persist(created).flush();
    clientIds.push(created.id);
    return created;
  }

  /** Proposta em aberto com o operador, para pesar na D02. */
  async function openProposal(operatorId: string, product: Product): Promise<void> {
    const em = orm.em.fork();
    const owner: Client = await client('5511900000000');
    em.persist(
      CreditProposal.create({
        client: em.getReference(Client, owner.id),
        product: em.getReference(Product, product.id),
        supplier: em.getReference(Supplier, product.supplier.id),
        operator: em.getReference(Operator, operatorId),
        requestedAmount: Money.create('1000'),
        status: 'AWAITING_OPERATOR',
      }),
    );
    await em.flush();
  }

  async function route(
    supplier: Supplier,
    product: Product,
    phone: string,
  ): Promise<RoutingResult> {
    const em = orm.em.fork();
    const result: RoutingResult = await new OperatorRoutingService().pick(em, {
      supplierId: supplier.id,
      productId: product.id,
      clientPhone: phone,
    });
    await em.flush();
    return result;
  }

  it('F07: one operator for the area code and product receives it', async () => {
    const { supplier, cdc, refin } = await bank();
    const sp = await service().create(
      operatorInput(supplier.id, { product_ids: [cdc.id], area_codes: ['11'] }) as never,
    );
    // Atende o DDD, mas não o produto.
    await service().create(
      operatorInput(supplier.id, { product_ids: [refin.id], area_codes: ['11'] }) as never,
    );
    // Atende o produto, mas não o DDD.
    await service().create(
      operatorInput(supplier.id, { product_ids: [cdc.id], area_codes: ['21'] }) as never,
    );

    const result = await route(supplier, cdc, '+55 (11) 91234-5678');
    expect(result.operator?.id).toBe(sp.id);
    expect(result.reason).toBe('area-code');
    expect(result.areaCode).toBe('11');
  });

  it('F07: uses the client area code even without the leading 9', async () => {
    const { supplier, cdc } = await bank();
    const op = await service().create(
      operatorInput(supplier.id, { product_ids: [cdc.id], area_codes: ['19'] }) as never,
    );
    const result = await route(supplier, cdc, '551932345678');
    expect(result.operator?.id).toBe(op.id);
  });

  it('D02: among several, the one with fewer open proposals receives it', async () => {
    const { supplier, cdc } = await bank();
    const busy = await service().create(
      operatorInput(supplier.id, { product_ids: [cdc.id], area_codes: ['31'] }) as never,
    );
    const free = await service().create(
      operatorInput(supplier.id, { product_ids: [cdc.id], area_codes: ['31'] }) as never,
    );
    await openProposal(busy.id, cdc);

    const result = await route(supplier, cdc, '5531988887777');
    expect(result.operator?.id).toBe(free.id);
    expect(result.reason).toBe('least-open');
    expect(result.candidates).toBe(2);
  });

  it('D02: on a tie, rotates to whoever went longest without a proposal', async () => {
    const { supplier, cdc } = await bank();
    const a = await service().create(
      operatorInput(supplier.id, { product_ids: [cdc.id], area_codes: ['41'] }) as never,
    );
    const b = await service().create(
      operatorInput(supplier.id, { product_ids: [cdc.id], area_codes: ['41'] }) as never,
    );

    const first = await route(supplier, cdc, '5541911112222');
    const second = await route(supplier, cdc, '5541911112222');
    const third = await route(supplier, cdc, '5541911112222');
    expect(first.reason).toBe('round-robin');
    expect(new Set([first.operator?.id, second.operator?.id])).toEqual(new Set([a.id, b.id]));
    expect(third.operator?.id).toBe(first.operator?.id);
  });

  it('D01: no operator for the area code goes to the default operator', async () => {
    const { supplier, cdc } = await bank();
    await service().create(
      operatorInput(supplier.id, { product_ids: [cdc.id], area_codes: ['11'] }) as never,
    );
    const fallback = await service().create(
      operatorInput(supplier.id, { is_default: true }) as never,
    );

    const result = await route(supplier, cdc, '5585999990000');
    expect(result.operator?.id).toBe(fallback.id);
    expect(result.reason).toBe('default');
    expect(result.areaCode).toBe('85');
  });

  it('D01: inactive operators are skipped, and no default leaves it unassigned', async () => {
    const { supplier, cdc } = await bank();
    const only = await service().create(
      operatorInput(supplier.id, {
        product_ids: [cdc.id],
        area_codes: ['11'],
        is_default: true,
      }) as never,
    );
    await service().deactivate(only.id);

    const result = await route(supplier, cdc, '5511912345678');
    expect(result.operator).toBeNull();
    expect(result.reason).toBe('unassigned');
  });

  // ---------------------------------------------------------------- F27

  function acceptance(): AcceptanceService {
    const em = orm.em.fork();
    const storage = {
      saveSignature: async () => ({ key: 'signatures/teste.png' }),
      readSignature: async () => new Uint8Array([1]),
    } as unknown as StorageService;
    const assignment = new OperatorAssignmentService(
      em,
      new BankRoutingService(new OperatorRoutingService()),
      whatsapp,
    );
    return new AcceptanceService(em.getRepository(CreditProposal), em, assignment, storage);
  }

  async function awaitingAcceptance(product: Product, phone: string): Promise<CreditProposal> {
    const em = orm.em.fork();
    const owner: Client = await client(phone);
    const proposal: CreditProposal = CreditProposal.create({
      client: em.getReference(Client, owner.id),
      product: em.getReference(Product, product.id),
      requestedAmount: Money.create('80000'),
      status: 'AWAITING_ACCEPTANCE',
      acceptanceToken: `tok-${unique()}`,
    });
    await em.persist(proposal).flush();
    return proposal;
  }

  it('F27: client acceptance goes straight to the operator chosen by area code', async () => {
    const { supplier, cdc } = await bank();
    const op = await service().create(
      operatorInput(supplier.id, {
        product_ids: [cdc.id],
        area_codes: ['21'],
        phone: '5521977776666',
      }) as never,
    );
    const proposal = await awaitingAcceptance(cdc, '5521955554444');
    sent.length = 0;

    const result = await acceptance().decide(proposal.acceptanceToken ?? '', 'approve', {
      signature: `data:image/png;base64,${Buffer.from([137, 80, 78, 71]).toString('base64')}`,
    });
    await settleAfterResponse();
    expect(result).toMatchObject({ outcome: 'accepted', status: 'AWAITING_OPERATOR' });

    const em = orm.em.fork();
    const saved = await em.findOneOrFail(CreditProposal, { id: proposal.id });
    expect(saved.status).toBe('AWAITING_OPERATOR');
    expect(saved.operator?.id).toBe(op.id);
    expect(saved.supplier?.id).toBe(supplier.id);

    const events = await em.find(ProposalEvent, { proposal: proposal.id });
    const types = events.map((event) => event.type);
    expect(types).toContain('OPERATOR_ASSIGNED');
    expect(types).not.toContain('SUBMITTED_TO_PORTAL');
    expect(types).not.toContain('PORTAL_RESPONSE');
    const assigned = events.find((event) => event.type === 'OPERATOR_ASSIGNED');
    expect(assigned?.payload).toMatchObject({
      operatorId: op.id,
      reason: 'area-code',
      areaCode: '21',
    });

    // F16: o cliente recebe "autorizou"; o operador, o aviso da proposta.
    // F21: o aviso ao operador leva só o resumo e o link do termo.
    const toOperator = sent.filter((m) => m.phone === '5521977776666');
    expect(toOperator).toHaveLength(1);
    expect(toOperator[0].text).toContain('Nova proposta #');
    expect(toOperator[0].text).toContain('/aceite-operador/');
    expect(toOperator[0].text).not.toContain('pré-aprovada');
    const toClient = sent.filter((m) => m.phone === '5521955554444');
    expect(toClient.map((m) => m.text)).toEqual([
      expect.stringContaining('Recebemos sua autorização'),
    ]);
  });

  it('F27: without any operator the proposal waits unassigned, and nobody is messaged', async () => {
    const { cdc } = await bank();
    const proposal = await awaitingAcceptance(cdc, '5521955554444');
    sent.length = 0;

    const result = await acceptance().decide(proposal.acceptanceToken ?? '', 'approve', {
      signature: `data:image/png;base64,${Buffer.from([137, 80, 78, 71]).toString('base64')}`,
    });
    await settleAfterResponse();
    expect(result.status).toBe('AWAITING_OPERATOR');

    const em = orm.em.fork();
    const saved = await em.findOneOrFail(CreditProposal, { id: proposal.id });
    expect(saved.operator).toBeFalsy();
    const assigned = await em.findOneOrFail(ProposalEvent, {
      proposal: proposal.id,
      type: 'OPERATOR_ASSIGNED',
    });
    expect(assigned.payload).toMatchObject({ operatorId: null, reason: 'unassigned' });
    // Nenhum operador avisado: só o cliente recebe "autorizou" (F16).
    expect(sent.map((m) => m.phone)).toEqual(['5521955554444']);
  });
});
