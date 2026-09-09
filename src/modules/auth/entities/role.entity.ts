import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { registerEntity } from '../../../common/entity-registry';

interface RoleProps {
  name: string;
  description?: string;
}

/**
 * Role administrativa da plataforma. Uma role agrega um conjunto de scopes
 * via `role_scopes`. A autorização por endpoint é baseada em scopes
 * (`@Scope("clients:read")`), nunca diretamente em roles.
 */
@Entity({ tableName: 'roles' })
export class Role {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @Property({ type: 'string', length: 50, unique: true })
  public name!: string;

  @Property({ type: 'string', length: 255, nullable: true })
  public description?: string;

  @Property({ type: 'boolean', default: true })
  public isActive: boolean = true;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  @Property({
    type: 'timestamptz',
    defaultRaw: 'CURRENT_TIMESTAMP',
    onUpdate: () => new Date(),
  })
  public updatedAt: Date = new Date();

  private constructor() {}

  public static create(props: RoleProps): Role {
    const role: Role = new this();

    role.name = props.name;
    role.description = props.description;

    return role;
  }
}

registerEntity('Role', () => Role);
