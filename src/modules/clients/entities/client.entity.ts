import { Collection } from '@mikro-orm/core';
import { Entity, ManyToOne, OneToMany, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { entityRef } from '../../../common/entity-registry';
import type { CompanySupplier } from '../../suppliers/entities/company-supplier.entity';
import { ClientClass, type ClientPersonType } from './client-class.entity';
import { ClientGroup } from './client-group.entity';
import { ClientSubclass } from './client-subclass.entity';
import { ClientSubgroup } from './client-subgroup.entity';

export type AccountType = 'CHECKING' | 'SAVINGS';

interface ClientProps {
  code: string;
  personType: ClientPersonType;
  documentNumber: string;
  name: string;
  class?: ClientClass;
  subclass?: ClientSubclass;
  group?: ClientGroup;
  subgroup?: ClientSubgroup;
  phone?: string;
  email?: string;
  birthDate?: string;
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

  /** Número de cadastro do cliente no banco de dados — não é a PK. */
  @Property({ type: 'string', length: 20, unique: true })
  public code!: string;

  @ManyToOne(() => ClientClass, { joinColumn: 'class_id', nullable: true })
  public class?: ClientClass;

  @ManyToOne(() => ClientSubclass, { joinColumn: 'subclass_id', nullable: true })
  public subclass?: ClientSubclass;

  @ManyToOne(() => ClientGroup, { joinColumn: 'group_id', nullable: true })
  public group?: ClientGroup;

  @ManyToOne(() => ClientSubgroup, { joinColumn: 'subgroup_id', nullable: true })
  public subgroup?: ClientSubgroup;

  @Property({ type: 'string', length: 20 })
  public personType!: ClientPersonType;

  @Property({ type: 'string', length: 18, unique: true })
  public documentNumber!: string;

  @Property({ type: 'string', length: 255 })
  public name!: string;

  @Property({ type: 'string', length: 20, nullable: true })
  public phone?: string;

  @Property({ type: 'string', length: 255, nullable: true })
  public email?: string;

  /** F12: data de nascimento (AAAA-MM-DD), pedida pelo bot na indicação. */
  @Property({ type: 'date', nullable: true })
  public birthDate?: string;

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

  /** Assinatura desenhada no aceite (storage privado), reaproveitada nos próximos aceites. */
  @Property({ type: 'string', length: 255, nullable: true, hidden: true })
  public signatureKey?: string;

  @Property({ type: 'timestamptz', nullable: true })
  public signatureUpdatedAt?: Date;

  @Property({ type: 'boolean', default: true })
  public isActive: boolean = true;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: ClientProps): Client {
    const client: Client = new this();

    client.code = props.code;
    client.personType = props.personType;
    client.documentNumber = props.documentNumber;
    client.name = props.name;
    client.class = props.class;
    client.subclass = props.subclass;
    client.group = props.group;
    client.subgroup = props.subgroup;
    client.phone = props.phone;
    client.email = props.email;
    client.birthDate = props.birthDate;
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
