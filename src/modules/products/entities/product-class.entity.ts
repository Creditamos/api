import { Collection } from '@mikro-orm/core';
import { Entity, OneToMany, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { entityRef } from '../../../common/entity-registry';
import type { ProductSubclass } from './product-subclass.entity';

interface ProductClassProps {
  code: string;
  name: string;
}

@Entity({ tableName: 'product_classes' })
export class ProductClass {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  /** Código de negócio da Classe (ex.: "1") — não é a PK. */
  @Property({ type: 'string', length: 20, unique: true })
  public code!: string;

  @Property({ type: 'string', length: 100 })
  public name!: string;

  @Property({ type: 'boolean', default: true })
  public isActive: boolean = true;

  @OneToMany(
    () => entityRef<ProductSubclass>('ProductSubclass'),
    (subclass) => subclass.class,
  )
  public subclasses = new Collection<ProductSubclass>(this);

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: ProductClassProps): ProductClass {
    const productClass: ProductClass = new this();

    productClass.code = props.code;
    productClass.name = props.name;

    return productClass;
  }
}
