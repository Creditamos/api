import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { registerEntity } from '../../../common/entity-registry';
import { ProductSubclass } from '../../products/entities/product-subclass.entity';
import { Client } from './client.entity';

/** F23: linha de produto (subclasse de produto) que o parceiro pode indicar. */
@Entity({ tableName: 'client_product_lines' })
export class ClientProductLine {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => Client, { joinColumn: 'client_id', deleteRule: 'cascade' })
  public client!: Client;

  @ManyToOne(() => ProductSubclass, { joinColumn: 'product_subclass_id' })
  public productSubclass!: ProductSubclass;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(client: Client, productSubclass: ProductSubclass): ClientProductLine {
    const line: ClientProductLine = new this();
    line.client = client;
    line.productSubclass = productSubclass;
    return line;
  }
}

registerEntity('ClientProductLine', () => ClientProductLine);
