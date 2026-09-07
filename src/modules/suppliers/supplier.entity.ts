import { Collection } from '@mikro-orm/core';
import { Entity, OneToMany, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { entityRef } from '../../common/entity-registry';
import type { Product } from '../products/product.entity';
import type { CompanySupplier } from './company-supplier.entity';

interface SupplierProps {
  name: string;
  category: string;
}

@Entity({ tableName: 'suppliers' })
export class Supplier {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @Property({ type: 'string', length: 100 })
  public name!: string;

  @Property({ type: 'string', length: 50 })
  public category!: string;

  @Property({ type: 'boolean', default: true })
  public isActive: boolean = true;

  @OneToMany(
    () => entityRef<Product>('Product'),
    (product) => product.supplier,
  )
  public products = new Collection<Product>(this);

  @OneToMany(
    () => entityRef<CompanySupplier>('CompanySupplier'),
    (binding) => binding.supplier,
  )
  public companySuppliers = new Collection<CompanySupplier>(this);

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: SupplierProps): Supplier {
    const supplier: Supplier = new this();

    supplier.name = props.name;
    supplier.category = props.category;

    return supplier;
  }
}
