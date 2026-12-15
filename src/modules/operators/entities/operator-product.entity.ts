import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { registerEntity } from '../../../common/entity-registry';
import { Product } from '../../products/entities/product.entity';
import { Operator } from './operator.entity';

/** F05: produto do banco que o operador atende. */
@Entity({ tableName: 'operator_products' })
export class OperatorProduct {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => Operator, { joinColumn: 'operator_id', deleteRule: 'cascade' })
  public operator!: Operator;

  @ManyToOne(() => Product, { joinColumn: 'product_id', deleteRule: 'cascade' })
  public product!: Product;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(operator: Operator, product: Product): OperatorProduct {
    const link: OperatorProduct = new this();
    link.operator = operator;
    link.product = product;
    return link;
  }
}

registerEntity('OperatorProduct', () => OperatorProduct);
