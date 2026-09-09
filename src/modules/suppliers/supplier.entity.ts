import { Collection } from '@mikro-orm/core';
import { Entity, ManyToOne, OneToMany, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { entityRef } from '../../common/entity-registry';
import type { Product } from '../products/entities/product.entity';
import type { CompanySupplier } from './entities/company-supplier.entity';
import { SupplierClass } from './entities/supplier-class.entity';
import type { SupplierSubclass } from './entities/supplier-subclass.entity';

interface SupplierProps {
  code: string;
  name: string;
  class?: SupplierClass;
  subclass?: SupplierSubclass;
}

@Entity({ tableName: 'suppliers' })
export class Supplier {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  /** Número/código de cadastro da instituição (banco) — não é a PK. */
  @Property({ type: 'string', length: 20, unique: true })
  public code!: string;

  @Property({ type: 'string', length: 100 })
  public name!: string;

  @ManyToOne(() => SupplierClass, { joinColumn: 'class_id', nullable: true })
  public class?: SupplierClass;

  @ManyToOne(() => entityRef<SupplierSubclass>('SupplierSubclass'), {
    joinColumn: 'subclass_id',
    nullable: true,
  })
  public subclass?: SupplierSubclass;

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

    supplier.code = props.code;
    supplier.name = props.name;
    supplier.class = props.class;
    supplier.subclass = props.subclass;

    return supplier;
  }
}
