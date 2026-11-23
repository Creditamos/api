import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import { deterministicUuid } from '../src/common/utils/deterministic-uuid.util';
import { Product, type ProductClientType } from '../src/modules/products/entities/product.entity';
import { ProductSubclass } from '../src/modules/products/entities/product-subclass.entity';
import { Supplier } from '../src/modules/suppliers/supplier.entity';

const SUPPLIER_CODES: readonly string[] = ['341', '001'];

interface ProductCatalogItem {
  code: string;
  name: string;
  subclassCode: string;
  clientTypes: ProductClientType[];
}

const PRODUCT_CATALOG: readonly ProductCatalogItem[] = [
  { code: '001', name: 'CDC', subclassCode: '1.1', clientTypes: ['INDIVIDUAL', 'CORPORATE'] },
  {
    code: '002',
    name: 'Empréstimo Pessoal',
    subclassCode: '1.2',
    clientTypes: ['INDIVIDUAL', 'CORPORATE'],
  },
  {
    code: '003',
    name: 'Desconto em Folha',
    subclassCode: '1.3',
    clientTypes: ['INDIVIDUAL', 'CORPORATE'],
  },
  {
    code: '004',
    name: 'Saque Aniversário FGTS',
    subclassCode: '1.4',
    clientTypes: ['INDIVIDUAL', 'CORPORATE'],
  },
  {
    code: '005',
    name: 'Financiamento Casa Própria',
    subclassCode: '1.5',
    clientTypes: ['INDIVIDUAL', 'CORPORATE'],
  },
  {
    code: '006',
    name: 'Empréstimo com Garantia',
    subclassCode: '1.6',
    clientTypes: ['INDIVIDUAL', 'CORPORATE'],
  },
  {
    code: '007',
    name: 'Refinanciamento Veículo',
    subclassCode: '1.7',
    clientTypes: ['INDIVIDUAL', 'CORPORATE'],
  },
];

/**
 * Seeds a tabela `products` (1 seeder = 1 tabela).
 *
 * Consulta o supplier (`suppliers`) e a subclasse (`product_subclasses`)
 * criados pelos seus próprios seeders — não cria nenhum deles. A classe é
 * derivada da subclasse. Existe um produto por modalidade da especificação;
 * não inventa dezenas de produtos nem grupos/subgrupos.
 *
 * Idempotente: busca por supplier + code (UNIQUE) antes de persistir.
 */
export default class ProductsSeeder implements Seeder<EntityManager> {
  public readonly name = 'products';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    const em = ctx.em;
    const suppliers: Supplier[] = await em.find(Supplier, {
      code: { $in: [...SUPPLIER_CODES] },
    });

    for (const supplier of suppliers) {
      for (const item of PRODUCT_CATALOG) {
        const existing: Product | null = await em.findOne(Product, {
          supplier,
          code: item.code,
        });

        if (existing) {
          continue;
        }

        const subclass: ProductSubclass = await em.findOneOrFail(ProductSubclass, {
          code: item.subclassCode,
        });

        em.persist(
          Product.create({
            ...item,
            id: deterministicUuid(`product:${supplier.code}:${item.code}`),
            supplier,
            class: subclass.class,
            subclass,
          }),
        );
      }
    }

    await em.flush();

    console.log(
      `[seed] products garantidos para suppliers: ${suppliers.map((s) => s.name).join(', ')}`,
    );
  }
}
