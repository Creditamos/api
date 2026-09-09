import { Collection } from '@mikro-orm/core';
import { Entity, OneToMany, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { entityRef } from '../../../common/entity-registry';
import type { ClientSubclass } from './client-subclass.entity';

export type ClientPersonType = 'INDIVIDUAL' | 'CORPORATE';

interface ClientClassProps {
  code: string;
  name: string;
  allowedPersonTypes?: ClientPersonType[];
}

@Entity({ tableName: 'client_classes' })
export class ClientClass {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  /** Código de negócio da Classe (ex.: "1", "2") — não é a PK. */
  @Property({ type: 'string', length: 20, unique: true })
  public code!: string;

  @Property({ type: 'string', length: 100 })
  public name!: string;

  /** Tipos de pessoa (PJ/PF) permitidos para Clientes desta Classe. */
  @Property({ type: 'array' })
  public allowedPersonTypes: ClientPersonType[] = ['INDIVIDUAL', 'CORPORATE'];

  @Property({ type: 'boolean', default: true })
  public isActive: boolean = true;

  @OneToMany(
    () => entityRef<ClientSubclass>('ClientSubclass'),
    (subclass) => subclass.class,
  )
  public subclasses = new Collection<ClientSubclass>(this);

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: ClientClassProps): ClientClass {
    const clientClass: ClientClass = new this();

    clientClass.code = props.code;
    clientClass.name = props.name;
    clientClass.allowedPersonTypes = props.allowedPersonTypes ?? ['INDIVIDUAL', 'CORPORATE'];

    return clientClass;
  }

  public allows(personType: ClientPersonType): boolean {
    return this.allowedPersonTypes.includes(personType);
  }
}
