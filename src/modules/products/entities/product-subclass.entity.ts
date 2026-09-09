import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { registerEntity } from '../../../common/entity-registry';
import { ProductClass } from './product-class.entity';

interface ProductSubclassProps {
  class: ProductClass;
  code: string;
  name: string;
}

@Entity({ tableName: 'product_subclasses' })
export class ProductSubclass {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => ProductClass, { joinColumn: 'class_id' })
  public class!: ProductClass;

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

  public static create(props: ProductSubclassProps): ProductSubclass {
    const productSubclass: ProductSubclass = new this();

    productSubclass.class = props.class;
    productSubclass.code = props.code;
    productSubclass.name = props.name;

    return productSubclass;
  }
}

registerEntity('ProductSubclass', () => ProductSubclass);
