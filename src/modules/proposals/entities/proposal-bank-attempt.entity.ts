import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { registerEntity } from '../../../common/entity-registry';
import { Operator } from '../../operators/entities/operator.entity';
import { Product } from '../../products/entities/product.entity';
import { Supplier } from '../../suppliers/supplier.entity';
import { CreditProposal } from './credit-proposal.entity';

/**
 * F17: resultado de cada banco que recebeu a proposta.
 * - PENDING: com o banco agora (no máximo uma por proposta);
 * - APPROVED / REJECTED: decisão do operador;
 * - NO_RESPONSE: o gestor passou ao próximo banco porque o operador não respondeu;
 * - REPLACED: o gestor escolheu outro banco fora da ordem;
 * - CLOSED: a proposta foi encerrada (cancelada) com este banco.
 */
export const BANK_ATTEMPT_DECISIONS = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'NO_RESPONSE',
  'REPLACED',
  'CLOSED',
] as const;
export type BankAttemptDecision = (typeof BANK_ATTEMPT_DECISIONS)[number];

/** Motivos da recusa do banco (lista curta da F17). */
export const BANK_REJECTION_REASONS = {
  SCORE: 'Score',
  INCOME: 'Renda',
  DOCUMENTS: 'Documentação',
  BANK_POLICY: 'Política do banco',
  OTHER: 'Outro',
} as const;
export type BankRejectionReason = keyof typeof BANK_REJECTION_REASONS;

interface ProposalBankAttemptProps {
  proposal: CreditProposal;
  supplier: Supplier;
  product: Product;
  operator?: Operator;
  manual?: boolean;
  actor?: string;
}

@Entity({ tableName: 'proposal_bank_attempts' })
export class ProposalBankAttempt {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => CreditProposal, { joinColumn: 'proposal_id', deleteRule: 'cascade' })
  public proposal!: CreditProposal;

  @ManyToOne(() => Supplier, { joinColumn: 'supplier_id' })
  public supplier!: Supplier;

  @ManyToOne(() => Product, { joinColumn: 'product_id' })
  public product!: Product;

  @ManyToOne(() => Operator, { joinColumn: 'operator_id', nullable: true, deleteRule: 'set null' })
  public operator?: Operator;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public sentAt: Date = new Date();

  @Property({ type: 'timestamptz', nullable: true })
  public decidedAt?: Date;

  @Property({ type: 'string', length: 20, default: 'PENDING' })
  public decision: BankAttemptDecision = 'PENDING';

  @Property({ type: 'string', length: 30, nullable: true })
  public reason?: BankRejectionReason;

  @Property({ type: 'string', length: 500, nullable: true })
  public reasonNote?: string;

  /** Enviada pelo gestor fora da ordem ("Escolher banco"). */
  @Property({ type: 'boolean', default: false })
  public manual: boolean = false;

  /** Quem fez a ação manual ou decidiu pelo painel. */
  @Property({ type: 'string', length: 255, nullable: true })
  public actor?: string;

  private constructor() {}

  public static create(props: ProposalBankAttemptProps): ProposalBankAttempt {
    const attempt: ProposalBankAttempt = new this();
    attempt.proposal = props.proposal;
    attempt.supplier = props.supplier;
    attempt.product = props.product;
    attempt.operator = props.operator;
    attempt.manual = props.manual ?? false;
    attempt.actor = props.actor;
    return attempt;
  }

  public close(
    decision: Exclude<BankAttemptDecision, 'PENDING'>,
    extra: { reason?: BankRejectionReason; note?: string; actor?: string } = {},
  ): void {
    this.decision = decision;
    this.decidedAt = new Date();
    this.reason = extra.reason;
    this.reasonNote = extra.note?.trim().slice(0, 500) || undefined;
    if (extra.actor) this.actor = extra.actor;
  }
}

registerEntity('ProposalBankAttempt', () => ProposalBankAttempt);
