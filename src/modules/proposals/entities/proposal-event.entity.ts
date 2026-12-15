import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { CreditProposal } from './credit-proposal.entity';

export const PROPOSAL_EVENT_TYPES = {
  PROPOSAL_CREATED: 'PROPOSAL_CREATED',
  /** F08: termo do parceiro assinado para esta indicação. */
  PARTNER_TERM_ACCEPTED: 'PARTNER_TERM_ACCEPTED',
  ACCEPTANCE_SENT: 'ACCEPTANCE_SENT',
  CLIENT_ACCEPTED: 'CLIENT_ACCEPTED',
  CLIENT_DECLINED: 'CLIENT_DECLINED',
  SUBMITTED_TO_PORTAL: 'SUBMITTED_TO_PORTAL',
  PORTAL_RESPONSE: 'PORTAL_RESPONSE',
  OPERATOR_ASSIGNED: 'OPERATOR_ASSIGNED',
  OPERATOR_DECISION: 'OPERATOR_DECISION',
  /** F17: a proposta foi enviada a um banco (pela ordem, escolhido ou manual). */
  BANK_SENT: 'BANK_SENT',
  /** F17: decisão do banco da vez (aprovou, recusou, sem resposta, trocado). */
  BANK_DECISION: 'BANK_DECISION',
  /** F17: nenhum banco disponível (sem banco) ou o último recusou (final). */
  NO_BANK_AVAILABLE: 'NO_BANK_AVAILABLE',
  STATUS_CHANGED: 'STATUS_CHANGED',
  /** F16: aviso de etapa enviado ao parceiro ou ao cliente (com número e texto). */
  NOTICE_SENT: 'NOTICE_SENT',
  /** F21: link do termo de confidencialidade enviado ao operador. */
  OPERATOR_TERM_SENT: 'OPERATOR_TERM_SENT',
  /** F21: operador confirmou o termo; os dados do cliente foram liberados para ele. */
  OPERATOR_TERM_ACCEPTED: 'OPERATOR_TERM_ACCEPTED',
  /** F21: operador recusou o termo; os dados continuam bloqueados. */
  OPERATOR_TERM_DECLINED: 'OPERATOR_TERM_DECLINED',
  /** F24: cotação do Seguro Saúde (PDF) anexada pelo operador. */
  QUOTE_DOCUMENT_ATTACHED: 'QUOTE_DOCUMENT_ATTACHED',
} as const;

export type ProposalEventType = (typeof PROPOSAL_EVENT_TYPES)[keyof typeof PROPOSAL_EVENT_TYPES];

interface ProposalEventProps {
  proposal: CreditProposal;
  type: ProposalEventType | string;
  payload?: Record<string, unknown>;
}

/**
 * Histórico/timeline de uma proposta de crédito.
 *
 * Cada transição relevante do fluxo (criação via bot, aceite do cliente,
 * envio ao portal do banco, resposta do portal, decisão do operador, etc.)
 * vira um evento imutável, permitindo ao painel e ao controlador FNAI
 * reconstruir a jornada da solicitação.
 */
@Entity({ tableName: 'proposal_events' })
export class ProposalEvent {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => CreditProposal, { joinColumn: 'proposal_id' })
  public proposal!: CreditProposal;

  @Property({ type: 'string', length: 40 })
  public type!: string;

  @Property({ type: 'json', nullable: true })
  public payload?: Record<string, unknown>;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: ProposalEventProps): ProposalEvent {
    const event: ProposalEvent = new this();

    event.proposal = props.proposal;
    event.type = props.type;
    event.payload = props.payload;

    return event;
  }
}
