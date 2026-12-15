import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { registerEntity } from '../../../common/entity-registry';
import { Operator } from '../../operators/entities/operator.entity';
import { CreditProposal } from './credit-proposal.entity';

/** REVOKED: a proposta passou para outro operador antes da assinatura. */
export type OperatorTermStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'REVOKED';

/** Validade do link do termo enviado ao operador (F21). */
export const OPERATOR_TERM_TTL_MS: number = 7 * 24 * 60 * 60 * 1000;

/** Depois deste tempo sem assinatura, o gestor vê um alerta no painel. */
export const OPERATOR_TERM_ALERT_MS: number = 24 * 60 * 60 * 1000;

interface OperatorTermAcceptanceProps {
  token: string;
  operator: Operator;
  proposal: CreditProposal;
  now?: Date;
}

/**
 * F21 (D13): termo de confidencialidade do operador, um por proposta que ele
 * assume. Antes de assinar, o operador não vê os dados do cliente. O link vale
 * só para aquele operador e aquela proposta, é de uso único e vence em 7 dias.
 */
@Entity({ tableName: 'operator_term_acceptances' })
export class OperatorTermAcceptance {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @Property({ type: 'string', length: 64, unique: true })
  public token!: string;

  @ManyToOne(() => Operator, { joinColumn: 'operator_id' })
  public operator!: Operator;

  @ManyToOne(() => CreditProposal, { joinColumn: 'proposal_id' })
  public proposal!: CreditProposal;

  /** Telefone do operador para onde o link foi enviado. */
  @Property({ type: 'string', length: 20, nullable: true })
  public phone?: string;

  @Property({ type: 'string', length: 20 })
  public status: OperatorTermStatus = 'PENDING';

  @Property({ type: 'timestamptz' })
  public expiresAt!: Date;

  @Property({ type: 'timestamptz', nullable: true })
  public decidedAt?: Date;

  @Property({ type: 'string', length: 40, nullable: true })
  public termVersion?: string;

  @Property({ type: 'string', length: 255, nullable: true, hidden: true })
  public signatureKey?: string;

  /** `new`: desenhada neste aceite; `saved`: a assinatura que o operador já tinha. */
  @Property({ type: 'string', length: 10, nullable: true })
  public signatureSource?: 'new' | 'saved';

  @Property({ type: 'string', length: 64, nullable: true })
  public ip?: string;

  @Property({ type: 'string', length: 300, nullable: true })
  public userAgent?: string;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: OperatorTermAcceptanceProps): OperatorTermAcceptance {
    const acceptance: OperatorTermAcceptance = new this();
    const now: Date = props.now ?? new Date();
    acceptance.token = props.token;
    acceptance.operator = props.operator;
    acceptance.proposal = props.proposal;
    acceptance.phone = props.operator.phone;
    acceptance.createdAt = now;
    acceptance.expiresAt = new Date(now.getTime() + OPERATOR_TERM_TTL_MS);
    return acceptance;
  }

  public isExpired(now: Date = new Date()): boolean {
    return this.status === 'PENDING' && this.expiresAt.getTime() <= now.getTime();
  }
}

registerEntity('OperatorTermAcceptance', () => OperatorTermAcceptance);
