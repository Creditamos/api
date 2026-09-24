import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import { ProductClass } from '../src/modules/products/entities/product-class.entity';
import { ProductSubclass } from '../src/modules/products/entities/product-subclass.entity';

const CREDIT_CLASS_CODE: string = '1';

interface ProductSubclassCatalogItem {
  code: string;
  name: string;
}

const PRODUCT_SUBCLASS_CATALOG: readonly ProductSubclassCatalogItem[] = [
  { code: '1.1', name: 'CDC' },
  { code: '1.2', name: 'Empréstimo Pessoal' },
  { code: '1.3', name: 'Desconto em Folha' },
  { code: '1.4', name: 'Saque Aniversário FGTS' },
  { code: '1.5', name: 'Financiamento Casa Própria' },
  { code: '1.6', name: 'Empréstimo com Garantia' },
  { code: '1.7', name: 'Refinanciamento Veículo' },
];

/**
 * Seeds a tabela `product_subclasses` (1 seeder = 1 tabela).
 *
 * Consulta a Classe (`product_classes`) criada em
 * `product-classes.seeder.ts` e persiste apenas as subclasses. Cada registro
 * da planilha de "Tipos de Classes" é uma Subclasse da Classe "Crédito"
 * (todos aparecem com o código "1").
 *
 * Idempotente: busca por code (UNIQUE) antes de persistir.
 */
export default class ProductSubclassesSeeder implements Seeder<EntityManager> {
  public readonly name = 'product-subclasses';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    const em = ctx.em;
    const creditClass: ProductClass = await em.findOneOrFail(ProductClass, {
      code: CREDIT_CLASS_CODE,
    });

    for (const item of PRODUCT_SUBCLASS_CATALOG) {
      const existing: ProductSubclass | null = await em.findOne(ProductSubclass, {
        code: item.code,
      });

      if (!existing) {
        em.persist(ProductSubclass.create({ ...item, class: creditClass }));
      }
    }

    await em.flush();

    console.log(
      `[seed] product_subclasses garantidas: ${PRODUCT_SUBCLASS_CATALOG.map((item) => item.code).join(', ')}`,
    );
  }
}
