import { Collection } from '@mikro-orm/core';
import { Entity, ManyToOne, OneToMany, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { entityRef } from '../../common/entity-registry';
import type { CompanySupplier } from '../suppliers/company-supplier.entity';

export type AccountType = 'CHECKING' | 'SAVINGS';

interface ClientProps {
  category: string;
  personType: string;
  documentNumber: string;
  name: string;
  subcategory?: string;
  phone?: string;
  bankCode?: string;
  agency?: string;
  account?: string;
  accountDigit?: string;
  accountType?: AccountType;
  frontDocumentUrl?: string;
  backDocumentUrl?: string;
}

@Entity({ tableName: 'clients' })
export class Client {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => Client, { joinColumn: 'headquarters_id', nullable: true })
  public headquarters?: Client;

  @OneToMany(
    () => Client,
    (client) => client.headquarters,
  )
  public employees = new Collection<Client>(this);

  @OneToMany(
    () => entityRef<CompanySupplier>('CompanySupplier'),
    (binding) => binding.headquarters,
  )
  public companySuppliers = new Collection<CompanySupplier>(this);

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

  @Property({ type: 'string', length: 10, nullable: true })
  public bankCode?: string;

  @Property({ type: 'string', length: 10, nullable: true })
  public agency?: string;

  @Property({ type: 'string', length: 20, nullable: true })
  public account?: string;

  @Property({ type: 'string', length: 2, nullable: true })
  public accountDigit?: string;

  @Property({ type: 'string', length: 10, nullable: true })
  public accountType?: AccountType;

  @Property({ type: 'string', length: 1024, nullable: true })
  public frontDocumentUrl?: string;

  @Property({ type: 'string', length: 1024, nullable: true })
  public backDocumentUrl?: string;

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
    client.bankCode = props.bankCode;
    client.agency = props.agency;
    client.account = props.account;
    client.accountDigit = props.accountDigit;
    client.accountType = props.accountType;
    client.frontDocumentUrl = props.frontDocumentUrl;
    client.backDocumentUrl = props.backDocumentUrl;

    return client;
  }
}
