import { Entity, ManyToOne, PrimaryKey, Property, Unique } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { registerEntity } from '../../../common/entity-registry';
import { Supplier } from '../../suppliers/supplier.entity';
import { ProductClass } from './product-class.entity';
import { ProductSubclass } from './product-subclass.entity';

export type ProductClientType = 'INDIVIDUAL' | 'CORPORATE';

interface ProductProps {
  id?: string;
  supplier: Supplier;
  class: ProductClass;
  subclass?: ProductSubclass;
  code: string;
  name: string;
  clientTypes: ProductClientType[];
}

@Entity({ tableName: 'products' })
@Unique({ properties: ['supplier', 'code'] })
export class Product {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => Supplier, { joinColumn: 'supplier_id' })
  public supplier!: Supplier;

  @ManyToOne(() => ProductClass, { joinColumn: 'class_id' })
  public class!: ProductClass;

  @ManyToOne(() => ProductSubclass, { joinColumn: 'subclass_id', nullable: true })
  public subclass?: ProductSubclass;

  /** Código/número de negócio do Produto (ex.: "001") — não é a PK. Único por Supplier. */
  @Property({ type: 'string', length: 20 })
  public code!: string;

  @Property({ type: 'string', length: 100 })
  public name!: string;

  @Property({ type: 'array' })
  public clientTypes: ProductClientType[] = ['INDIVIDUAL', 'CORPORATE'];

  @Property({ type: 'boolean', default: true })
  public isActive: boolean = true;

  /** F17: posição do banco na ordem de preferência da linha (1 = primeiro). */
  @Property({ type: 'integer', nullable: true })
  public linePriority?: number;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: ProductProps): Product {
    const product: Product = new this();

    if (props.id) {
      product.id = props.id;
    }

    product.supplier = props.supplier;
    product.class = props.class;
    product.subclass = props.subclass;
    product.code = props.code;
    product.name = props.name;
    product.clientTypes = props.clientTypes;

    return product;
  }
}

registerEntity('Product', () => Product);
