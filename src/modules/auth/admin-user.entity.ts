import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';

export type AdminRole = 'SUPER_ADMIN' | 'ADMIN';

export const ADMIN_ROLES: readonly AdminRole[] = ['SUPER_ADMIN', 'ADMIN'] as const;

interface AdminUserProps {
  name: string;
  email: string;
  passwordHash: string;
  role?: AdminRole;
}

/**
 * Identidade administrativa da plataforma Creditamos.
 *
 * Quem acessa o painel interno é um AdminUser — distinto das entidades de
 * domínio (Client, Operator, Supplier), que representam o negócio gerenciado
 * e nunca devem ser tratadas como usuários do painel.
 */
@Entity({ tableName: 'admin_users' })
export class AdminUser {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @Property({ type: 'string', length: 255 })
  public name!: string;

  @Property({ type: 'string', length: 255, unique: true })
  public email!: string;

  @Property({ type: 'string', length: 255 })
  public passwordHash!: string;

  @Property({ type: 'string', length: 20, default: 'ADMIN' })
  public role: AdminRole = 'ADMIN';

  @Property({ type: 'boolean', default: true })
  public isActive: boolean = true;

  @Property({ type: 'timestamptz', nullable: true })
  public lastLoginAt?: Date;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  @Property({
    type: 'timestamptz',
    defaultRaw: 'CURRENT_TIMESTAMP',
    onUpdate: () => new Date(),
  })
  public updatedAt: Date = new Date();

  private constructor() {}

  public static create(props: AdminUserProps): AdminUser {
    const admin: AdminUser = new this();

    admin.name = props.name;
    admin.email = props.email.toLowerCase();
    admin.passwordHash = props.passwordHash;
    admin.role = props.role ?? 'ADMIN';

    return admin;
  }

  public toPublic(): AdminPublicProfile {
    return {
      id: this.id,
      name: this.name,
      email: this.email,
      role: this.role,
      lastLoginAt: this.lastLoginAt ?? null,
    };
  }
}

export interface AdminPublicProfile {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  lastLoginAt: Date | null;
}
