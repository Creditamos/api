import { Collection } from '@mikro-orm/core';
import { Entity, OneToMany, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { entityRef, registerEntity } from '../../../common/entity-registry';
import type { UserRole } from './user-role.entity';

interface UserProps {
  name: string;
  email: string;
  passwordHash: string;
}

/**
 * Identidade administrativa da plataforma Creditamos.
 *
 * Um usuário do painel pode possuir múltiplas roles (via `user_roles`); a
 * autorização por endpoint é feita por scopes agregados dessas roles
 * (`@Scope("clients:read")`), nunca por uma coluna `role` única.
 */
@Entity({ tableName: 'users' })
export class User {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @Property({ type: 'string', length: 255 })
  public name!: string;

  @Property({ type: 'string', length: 255, unique: true })
  public email!: string;

  @Property({ type: 'string', length: 255 })
  public passwordHash!: string;

  @Property({ type: 'boolean', default: true })
  public isActive: boolean = true;

  @OneToMany(
    () => entityRef<UserRole>('UserRole'),
    (userRole) => userRole.user,
  )
  public userRoles = new Collection<UserRole>(this);

  @Property({ type: 'timestamptz', nullable: true })
  public lastLoginAt?: Date;

  /** URL pública da foto do usuário (mostrada na Top Bar). */
  @Property({ type: 'string', length: 500, nullable: true })
  public avatarUrl?: string | null;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  @Property({
    type: 'timestamptz',
    defaultRaw: 'CURRENT_TIMESTAMP',
    onUpdate: () => new Date(),
  })
  public updatedAt: Date = new Date();

  private constructor() {}

  public static create(props: UserProps): User {
    const user: User = new this();

    user.name = props.name;
    user.email = props.email.toLowerCase();
    user.passwordHash = props.passwordHash;

    return user;
  }

  /** `scopes`: permissões efetivas (via roles ativas), quando já carregadas. */
  public toPublic(scopes: Iterable<string> = []): UserPublicProfile {
    const roleNames: string[] = this.userRoles.isInitialized()
      ? this.userRoles
          .getItems()
          .filter((userRole) => userRole.role?.isActive !== false)
          .map((userRole) => userRole.role?.name)
          .filter((name): name is string => name != null)
      : [];

    return {
      id: this.id,
      name: this.name,
      email: this.email,
      roleNames,
      scopes: [...scopes].sort(),
      lastLoginAt: this.lastLoginAt ?? null,
      avatarUrl: this.avatarUrl ?? null,
    };
  }
}

registerEntity('User', () => User);

export interface UserPublicProfile {
  id: string;
  name: string;
  email: string;
  roleNames: string[];
  scopes: string[];
  lastLoginAt: Date | null;
  avatarUrl: string | null;
}
