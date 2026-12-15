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
import mikroOrmConfig from '../../../mikro-orm.config';
import { Product } from '../../products/entities/product.entity';
import { ProductClass } from '../../products/entities/product-class.entity';
import { Supplier } from '../../suppliers/supplier.entity';
import { Operator } from '../entities/operator.entity';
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
});
