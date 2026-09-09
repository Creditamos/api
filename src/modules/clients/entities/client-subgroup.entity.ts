import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { registerEntity } from '../../../common/entity-registry';
import { ClientGroup } from './client-group.entity';

interface ClientSubgroupProps {
  group: ClientGroup;
  code: string;
  name: string;
}

@Entity({ tableName: 'client_subgroups' })
export class ClientSubgroup {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => ClientGroup, { joinColumn: 'group_id' })
  public group!: ClientGroup;

  /** Código de negócio do Subgrupo (catálogo ainda a definir) — não é a PK. */
  @Property({ type: 'string', length: 20, unique: true })
  public code!: string;

  @Property({ type: 'string', length: 100 })
  public name!: string;

  @Property({ type: 'boolean', default: true })
  public isActive: boolean = true;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: ClientSubgroupProps): ClientSubgroup {
    const clientSubgroup: ClientSubgroup = new this();

    clientSubgroup.group = props.group;
    clientSubgroup.code = props.code;
    clientSubgroup.name = props.name;

    return clientSubgroup;
  }
}

registerEntity('ClientSubgroup', () => ClientSubgroup);
