import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import { ProductClass } from '../src/modules/products/entities/product-class.entity';

interface ProductClassCatalogItem {
  code: string;
  name: string;
}

const PRODUCT_CLASS_CATALOG: readonly ProductClassCatalogItem[] = [
  { code: '1', name: 'Crédito' },
];

/**
 * Seeds a tabela `product_classes` (1 seeder = 1 tabela).
 *
 * Catálogo de modalidades de crédito. A planilha de origem rotula os
 * produtos com a coluna "Classe", mas todos compartilham o mesmo código
 * ("1"); portanto representam uma única Classe de negócio com múltiplas
 * Subclasses (ver `product-subclasses.seeder.ts`). Não inventa grupos nem
 * subgrupos.
 *
 * Idempotente: busca por code (UNIQUE) antes de persistir.
 */
export default class ProductClassesSeeder implements Seeder<EntityManager> {
  public readonly name = 'product-classes';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    const em = ctx.em;

    for (const item of PRODUCT_CLASS_CATALOG) {
      const existing: ProductClass | null = await em.findOne(ProductClass, { code: item.code });

      if (!existing) {
        em.persist(ProductClass.create(item));
      }
    }

    await em.flush();

    console.log(
      `[seed] product_classes garantidas: ${PRODUCT_CLASS_CATALOG.map((item) => item.code).join(', ')}`,
    );
  }
}