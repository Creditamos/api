import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';

interface SupplierProps {
  name: string;
  category: string;
}

@Entity({ tableName: 'suppliers' })
export class Supplier {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @Property({ length: 100 })
  public name!: string;

  @Property({ length: 50 })
  public category!: string;

  @Property({ default: true })
  public isActive: boolean = true;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() { }

  public static create(props: SupplierProps): Supplier {
    const supplier: Supplier = new this();

    supplier.name = props.name;
    supplier.category = props.category;

    return supplier;
  }
}
