import { Entity, PrimaryKey, Property, ManyToOne } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';

interface ClientProps {
  category: string;
  personType: string;
  documentNumber: string;
  name: string;
  subcategory?: string;
  phone?: string;
}

@Entity({ tableName: 'clients' })
export class Client {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => Client, { joinColumn: 'headquarters_id', nullable: true })
  public headquarters?: Client;

  @ManyToOne(() => Client, { joinColumn: 'master_agent_id', nullable: true })
  public masterAgent?: Client;

  @Property({ length: 50 })
  public category!: string;

  @Property({ length: 50, nullable: true })
  public subcategory?: string;

  @Property({ length: 20 })
  public personType!: string;

  @Property({ length: 18, unique: true })
  public documentNumber!: string;

  @Property({ length: 255 })
  public name!: string;

  @Property({ length: 20, nullable: true })
  public phone?: string;

  @Property({ default: true })
  public isActive: boolean = true;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() { }

  public static create(props: ClientProps): Client {
    const client: Client = new this();

    client.category = props.category;
    client.subcategory = props.subcategory;
    client.personType = props.personType;
    client.documentNumber = props.documentNumber;
    client.name = props.name;
    client.phone = props.phone;

    return client;
  }
}
