import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import { Client } from '../src/modules/clients/entities/client.entity';
import { CompanySupplier } from '../src/modules/suppliers/entities/company-supplier.entity';
import { Supplier } from '../src/modules/suppliers/supplier.entity';

interface CompanySupplierSeedSpec {
  headquartersCode: string;
  supplierCode: string;
  marginRate: string;
  maxTerm: number;
}

const COMPANY_SUPPLIER_CATALOG: readonly CompanySupplierSeedSpec[] = [
  { headquartersCode: '2', supplierCode: '341', marginRate: '0.0250', maxTerm: 24 },
  { headquartersCode: '2', supplierCode: '001', marginRate: '0.0250', maxTerm: 24 },
];

/**
 * Seeds a tabela `company_suppliers` (1 seeder = 1 tabela).
 *
 * Consulta o headquarters (`clients`) e o supplier (`suppliers`) criados em
 * seus próprios seeders e persiste apenas o vínculo. Idempotente: verifica a
 * unique (headquarters_id, supplier_id) antes de persistir.
 */
export default class CompanySuppliersSeeder implements Seeder<EntityManager> {
  public readonly name = 'company-suppliers';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    const em = ctx.em;

    for (const item of COMPANY_SUPPLIER_CATALOG) {
      const headquarters: Client = await em.findOneOrFail(Client, { code: item.headquartersCode });
      const supplier: Supplier = await em.findOneOrFail(Supplier, { code: item.supplierCode });

      const existing: CompanySupplier | null = await em.findOne(CompanySupplier, {
        headquarters,
        supplier,
      });

      if (!existing) {
        em.persist(
          CompanySupplier.create({
            headquarters,
            supplier,
            marginRate: item.marginRate,
            maxTerm: item.maxTerm,
          }),
        );
      }
    }

    await em.flush();

    console.log(`[seed] company_suppliers garantidos: ${COMPANY_SUPPLIER_CATALOG.length}`);
  }
}
