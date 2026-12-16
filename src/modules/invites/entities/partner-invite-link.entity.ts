import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';

export type InviteLinkStatus = 'ACTIVE' | 'REVOKED';

/**
 * F30/F31: link de convite de um parceiro (ou da Creditamos, sem parceiro).
 * Renovar cria um link novo e revoga o anterior; cada versão guarda os
 * próprios acessos e cadastros.
 */
@Entity({ tableName: 'partner_invite_links' })
export class PartnerInviteLink {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  /** Parceiro que convida; `null` é o convite da Creditamos (F31). */
  @Property({ type: 'uuid', nullable: true })
  public partnerId?: string | null;

  @Property({ type: 'string', length: 40, unique: true })
  public token!: string;

  @Property({ type: 'string', length: 10, default: 'ACTIVE' })
  public status: InviteLinkStatus = 'ACTIVE';

  /** Nome de quem gerou o link no painel. */
  @Property({ type: 'string', length: 255, nullable: true })
  public createdBy?: string | null;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  @Property({ type: 'timestamptz', nullable: true })
  public revokedAt?: Date | null;
}
