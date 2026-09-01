import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/es';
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

  @Property({ type: 'string', length: 50 })
  public category!: string;

  @Property({ type: 'string', length: 50, nullable: true })
  public subcategory?: string;

  @Property({ type: 'string', length: 20 })
  public personType!: string;

  @Property({ type: 'string', length: 18, unique: true })
  public documentNumber!: string;

  @Property({ type: 'string', length: 255 })
  public name!: string;

  @Property({ type: 'string', length: 20, nullable: true })
  public phone?: string;

  @Property({ type: 'boolean', default: true })
  public isActive: boolean = true;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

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
