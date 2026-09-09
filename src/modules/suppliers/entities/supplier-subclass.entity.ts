import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { registerEntity } from '../../../common/entity-registry';
import { SupplierClass } from './supplier-class.entity';

interface SupplierSubclassProps {
  class: SupplierClass;
  code: string;
  name: string;
}

@Entity({ tableName: 'supplier_subclasses' })
export class SupplierSubclass {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => SupplierClass, { joinColumn: 'class_id' })
  public class!: SupplierClass;

  /** Código de negócio da Subclasse (ex.: "1.1") — não é a PK. */
  @Property({ type: 'string', length: 20, unique: true })
  public code!: string;

  @Property({ type: 'string', length: 100 })
  public name!: string;

  @Property({ type: 'boolean', default: true })
  public isActive: boolean = true;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: SupplierSubclassProps): SupplierSubclass {
    const supplierSubclass: SupplierSubclass = new this();

    supplierSubclass.class = props.class;
    supplierSubclass.code = props.code;
    supplierSubclass.name = props.name;

    return supplierSubclass;
  }
}

registerEntity('SupplierSubclass', () => SupplierSubclass);
