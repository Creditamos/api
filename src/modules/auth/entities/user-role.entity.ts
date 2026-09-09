import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { entityRef, registerEntity } from '../../../common/entity-registry';
import type { Role } from './role.entity';
import type { User } from './user.entity';

/**
 * Associação N:N entre usuário e role (`user_roles`). Um usuário pode
 * possuir múltiplas roles.
 */
@Entity({ tableName: 'user_roles' })
export class UserRole {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => entityRef<User>('User'), { joinColumn: 'user_id' })
  public user!: User;

  @ManyToOne(() => entityRef<Role>('Role'), { joinColumn: 'role_id' })
  public role!: Role;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(user: User, role: Role): UserRole {
    const userRole: UserRole = new this();

    userRole.user = user;
    userRole.role = role;

    return userRole;
  }
}

registerEntity('UserRole', () => UserRole);
