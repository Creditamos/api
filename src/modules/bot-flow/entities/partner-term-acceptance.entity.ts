import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { registerEntity } from '../../../common/entity-registry';
import { Client } from '../../clients/entities/client.entity';
import { CreditProposal } from '../../proposals/entities/credit-proposal.entity';

export type PartnerTermStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED';

/** Validade do link do termo enviado ao parceiro. */
export const PARTNER_TERM_TTL_MS: number = 2 * 60 * 60 * 1000;

interface PartnerTermAcceptanceProps {
  token: string;
  partner: Client;
  phone: string;
  now?: Date;
}

/**
 * F08: aceite do termo do parceiro, um por indicação. O bot cria o registro e
 * manda o link; o parceiro assina na página (como o cliente) e o bot segue. No
 * fim da indicação, o aceite fica ligado à proposta criada, como prova (F10).
 */
@Entity({ tableName: 'partner_term_acceptances' })
export class PartnerTermAcceptance {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @Property({ type: 'string', length: 64, unique: true })
  public token!: string;

  @ManyToOne(() => Client, { joinColumn: 'partner_id' })
  public partner!: Client;

  /** Telefone de onde o parceiro conversa com o bot. */
  @Property({ type: 'string', length: 20 })
  public phone!: string;

  @Property({ type: 'string', length: 20 })
  public status: PartnerTermStatus = 'PENDING';

  @Property({ type: 'timestamptz' })
  public expiresAt!: Date;

  @Property({ type: 'timestamptz', nullable: true })
  public decidedAt?: Date;

  @Property({ type: 'string', length: 40, nullable: true })
  public termVersion?: string;

  @Property({ type: 'string', length: 255, nullable: true, hidden: true })
  public signatureKey?: string;

  /** `new`: desenhada neste aceite; `saved`: a assinatura que o parceiro já tinha. */
  @Property({ type: 'string', length: 10, nullable: true })
  public signatureSource?: 'new' | 'saved';

  @Property({ type: 'string', length: 64, nullable: true })
  public ip?: string;

  @Property({ type: 'string', length: 300, nullable: true })
  public userAgent?: string;

  @ManyToOne(() => CreditProposal, { joinColumn: 'proposal_id', nullable: true })
  public proposal?: CreditProposal;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: PartnerTermAcceptanceProps): PartnerTermAcceptance {
    const acceptance: PartnerTermAcceptance = new this();
    const now: Date = props.now ?? new Date();
    acceptance.token = props.token;
    acceptance.partner = props.partner;
    acceptance.phone = props.phone;
    acceptance.createdAt = now;
    acceptance.expiresAt = new Date(now.getTime() + PARTNER_TERM_TTL_MS);
    return acceptance;
  }

  public isExpired(now: Date = new Date()): boolean {
    return this.status === 'PENDING' && this.expiresAt.getTime() <= now.getTime();
  }
}

registerEntity('PartnerTermAcceptance', () => PartnerTermAcceptance);
