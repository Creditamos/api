import { Collection } from '@mikro-orm/core';
import { Entity, OneToMany, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { entityRef } from '../../../common/entity-registry';
import type { SupplierSubclass } from './supplier-subclass.entity';

interface SupplierClassProps {
  code: string;
  name: string;
}

@Entity({ tableName: 'supplier_classes' })
export class SupplierClass {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  /** Código de negócio da Classe (ex.: "1", "2") — não é a PK. */
  @Property({ type: 'string', length: 20, unique: true })
  public code!: string;

  @Property({ type: 'string', length: 100 })
  public name!: string;

  @Property({ type: 'boolean', default: true })
  public isActive: boolean = true;

  @OneToMany(
    () => entityRef<SupplierSubclass>('SupplierSubclass'),
    (subclass) => subclass.class,
  )
  public subclasses = new Collection<SupplierSubclass>(this);

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: SupplierClassProps): SupplierClass {
    const supplierClass: SupplierClass = new this();

    supplierClass.code = props.code;
    supplierClass.name = props.name;

    return supplierClass;
  }
}
