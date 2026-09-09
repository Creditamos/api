import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { entityRef, registerEntity } from '../../../common/entity-registry';
import type { Role } from './role.entity';
import type { Scope } from './scope.entity';

/**
 * Associação N:N entre role e scope (`role_scopes`). Define quais scopes
 * cada role possui.
 */
@Entity({ tableName: 'role_scopes' })
export class RoleScope {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => entityRef<Role>('Role'), { joinColumn: 'role_id' })
  public role!: Role;

  @ManyToOne(() => entityRef<Scope>('Scope'), { joinColumn: 'scope_id' })
  public scope!: Scope;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(role: Role, scope: Scope): RoleScope {
    const roleScope: RoleScope = new this();

    roleScope.role = role;
    roleScope.scope = scope;

    return roleScope;
  }
}

registerEntity('RoleScope', () => RoleScope);
