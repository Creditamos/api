import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { AdminUser } from './admin-user.entity';

interface AdminSessionProps {
  admin: AdminUser;
  tokenHash: string;
  expiresAt: Date;
  ipAddress?: string;
  userAgent?: string;
}

/**
 * Sessão de administrador. O token opaco entregue ao browser nunca é
 * persistido — apenas o SHA-256 (hex) em `tokenHash`.
 */
@Entity({ tableName: 'admin_sessions' })
export class AdminSession {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => AdminUser, { joinColumn: 'admin_user_id' })
  public admin!: AdminUser;

  @Property({ type: 'string', length: 64, unique: true })
  public tokenHash!: string;

  @Property({ type: 'string', length: 45, nullable: true })
  public ipAddress?: string;

  @Property({ type: 'string', length: 512, nullable: true })
  public userAgent?: string;

  @Property({ type: 'timestamptz' })
  public expiresAt!: Date;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  @Property({ type: 'timestamptz', nullable: true })
  public revokedAt?: Date;

  private constructor() {}

  public static create(props: AdminSessionProps): AdminSession {
    const session: AdminSession = new this();

    session.admin = props.admin;
    session.tokenHash = props.tokenHash;
    session.expiresAt = props.expiresAt;
    session.ipAddress = props.ipAddress?.slice(0, 45);
    session.userAgent = props.userAgent?.slice(0, 512);

    return session;
  }

  public get isExpired(): boolean {
    return this.expiresAt.getTime() <= Date.now();
  }

  public get isRevoked(): boolean {
    return this.revokedAt != null;
  }

  public get isValid(): boolean {
    return !this.isRevoked && !this.isExpired;
  }

  public revoke(): void {
    if (this.revokedAt == null) {
      this.revokedAt = new Date();
    }
  }
}
