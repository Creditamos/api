import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import { Supplier } from '../src/modules/suppliers/supplier.entity';

interface SupplierCatalogItem {
  code: string;
  name: string;
}

const SUPPLIER_CATALOG: readonly SupplierCatalogItem[] = [
  { code: '341', name: 'Banco Itaú Unibanco' },
  { code: '237', name: 'Banco Bradesco' },
  { code: '033', name: 'Banco Santander (Brasil)' },
  { code: '655', name: 'Banco BV' },
  { code: '613', name: 'Omni Banco' },
  { code: '707', name: 'Banco Daycoval' },
  { code: '748', name: 'Banco Cooperativo Sicredi' },
  { code: '756', name: 'Banco Cooperativo Sicoob' },
  { code: '001', name: 'Banco Creditamos' },
];

/**
 * Seeds a tabela `suppliers` (1 seeder = 1 tabela).
 *
 * Suppliers são criados sem classificação (class_id/subclass_id ficam nulos —
 * colunas opcionais; a coluna removida `suppliers.category` não é utilizada).
 * Operadores e produtos que dependem destes suppliers são criados em seus
 * próprios seeders.
 *
 * Idempotente: busca por code (UNIQUE) antes de persistir.
 */
export default class SuppliersSeeder implements Seeder<EntityManager> {
  public readonly name = 'suppliers';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    const em = ctx.em;

    for (const item of SUPPLIER_CATALOG) {
      const existing: Supplier | null = await em.findOne(Supplier, { code: item.code });

      if (!existing) {
        em.persist(Supplier.create(item));
      }
    }

    await em.flush();

    console.log(
      `[seed] suppliers garantidos: ${SUPPLIER_CATALOG.map((item) => item.code).join(', ')}`,
    );
  }
}
