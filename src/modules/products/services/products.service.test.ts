import { describe, expect, it, mock } from 'bun:test';
import { ProductsService } from './products.service';

// F35 (PROD-03): produto não pode ser criado nem trocado para fornecedor inativo.
const ACTIVE = { id: 'sup-ativo', name: 'Banco Ativo', isActive: true };
const INACTIVE = { id: 'sup-inativo', name: 'Banco Inativo', isActive: false };
const SUPPLIERS: Record<string, typeof ACTIVE> = { [ACTIVE.id]: ACTIVE, [INACTIVE.id]: INACTIVE };

function build(product?: Record<string, unknown>) {
  const supplierRepo = { findOne: mock(async ({ id }: { id: string }) => SUPPLIERS[id] ?? null) };
  const repo = { findOne: mock(async () => product ?? null), count: mock(async () => 0) };
  const em = { persist: mock(() => undefined), flush: mock(async () => undefined) };
  const service = new ProductsService(
    // biome-ignore lint/suspicious/noExplicitAny: dublês mínimos dos repositórios
    repo as any,
    // biome-ignore lint/suspicious/noExplicitAny: dublês mínimos dos repositórios
    {} as any,
    // biome-ignore lint/suspicious/noExplicitAny: dublês mínimos dos repositórios
    {} as any,
    // biome-ignore lint/suspicious/noExplicitAny: dublês mínimos dos repositórios
    supplierRepo as any,
    // biome-ignore lint/suspicious/noExplicitAny: dublês mínimos dos repositórios
    em as any,
  );
  return { service, em };
}

const dto = { supplier_id: INACTIVE.id, class_id: 'c', code: 'P1', name: 'Produto' };

describe('F35 — fornecedor inativo', () => {
  it('recusa criar produto de fornecedor inativo', async () => {
    const { service, em } = build();
    // biome-ignore lint/suspicious/noExplicitAny: DTO parcial do teste
    await expect(service.create(dto as any)).rejects.toThrow('Fornecedor inativo');
    expect(em.persist).not.toHaveBeenCalled();
  });

  it('recusa trocar o fornecedor para um inativo', async () => {
    const product = { id: 'p', code: 'P1', name: 'Produto', supplier: ACTIVE };
    const { service, em } = build(product);
    await expect(service.update('p', { supplier_id: INACTIVE.id })).rejects.toThrow(
      'Fornecedor inativo',
    );
    expect(product.supplier).toBe(ACTIVE);
    expect(em.flush).not.toHaveBeenCalled();
  });

  it('continua editando produto de fornecedor que foi desativado depois', async () => {
    const product = {
      id: 'p',
      code: 'P1',
      name: 'Produto',
      supplier: INACTIVE,
      createdAt: new Date(),
    };
    const { service } = build(product);
    // Reenviar o mesmo fornecedor não é troca: não passa pela regra.
    const updated = await service.update('p', { supplier_id: INACTIVE.id, name: 'Produto novo' });
    expect(updated).toMatchObject({ name: 'Produto novo', supplierId: INACTIVE.id });
  });
});
