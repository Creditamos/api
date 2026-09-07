import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { registerEntity } from '../../common/entity-registry';
import { Supplier } from '../suppliers/supplier.entity';

interface ProductProps {
  supplier: Supplier;
  name: string;
  clientType: string;
}

@Entity({ tableName: 'products' })
export class Product {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => Supplier, { joinColumn: 'supplier_id' })
  public supplier!: Supplier;

  @Property({ type: 'string', length: 100 })
  public name!: string;

  @Property({ type: 'string', length: 20 })
  public clientType!: string;

  @Property({ type: 'boolean', default: true })
  public isActive: boolean = true;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: ProductProps): Product {
    const product: Product = new this();

    product.supplier = props.supplier;
    product.name = props.name;
    product.clientType = props.clientType;

    return product;
  }
}

registerEntity('Product', () => Product);
