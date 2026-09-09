import { Collection } from '@mikro-orm/core';
import { Entity, OneToMany, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { entityRef } from '../../../common/entity-registry';
import type { ClientSubgroup } from './client-subgroup.entity';

interface ClientGroupProps {
  code: string;
  name: string;
}

@Entity({ tableName: 'client_groups' })
export class ClientGroup {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  /** Código de negócio do Grupo (catálogo ainda a definir) — não é a PK. */
  @Property({ type: 'string', length: 20, unique: true })
  public code!: string;

  @Property({ type: 'string', length: 100 })
  public name!: string;

  @Property({ type: 'boolean', default: true })
  public isActive: boolean = true;

  @OneToMany(
    () => entityRef<ClientSubgroup>('ClientSubgroup'),
    (subgroup) => subgroup.group,
  )
  public subgroups = new Collection<ClientSubgroup>(this);

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: ClientGroupProps): ClientGroup {
    const clientGroup: ClientGroup = new this();

    clientGroup.code = props.code;
    clientGroup.name = props.name;

    return clientGroup;
  }
}
