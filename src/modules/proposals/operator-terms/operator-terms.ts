import { randomBytes } from 'node:crypto';
import type { EntityManager } from '@mikro-orm/postgresql';
import { operatorAcceptanceUrl } from '../../../common/config/acceptance.config';
import { ProposalStatusEnum } from '../../../value-objects/proposal-status.vo';
import {
  operator_proposal_returned_message,
  operator_term_link_message,
} from '../../bot-flow/messages/bot-messages';
import { toBrl } from '../../bot-flow/services/bot-flow.util';
import type { Operator } from '../../operators/entities/operator.entity';
import type { CreditProposal } from '../entities/credit-proposal.entity';
import {
  OPERATOR_TERM_ALERT_MS,
  OperatorTermAcceptance,
} from '../entities/operator-term-acceptance.entity';
import { PROPOSAL_EVENT_TYPES, ProposalEvent } from '../entities/proposal-event.entity';

/** Etapas em que a proposta ainda está com um operador do banco. */
export const OPERATOR_TERM_OPEN_STATUSES: readonly string[] = [
  ProposalStatusEnum.AWAITING_OPERATOR,
  ProposalStatusEnum.REVIEW,
  ProposalStatusEnum.PENDING_INFO,
  ProposalStatusEnum.APPROVED,
  ProposalStatusEnum.CONTRACT_SENT,
];

export interface OperatorTermIssue {
  acceptance: OperatorTermAcceptance;
  /** O operador já tinha confirmado o termo desta proposta. */
  alreadyAccepted: boolean;
  /** Aviso ao operador (sem dados do cliente), para mandar depois do commit. */
  message: { phone: string; text: string } | null;
}

/** Aceite confirmado do operador para a proposta, se houver. */
export async function acceptedOperatorTerm(
  em: EntityManager,
  proposalId: string,
  operatorId: string,
): Promise<OperatorTermAcceptance | null> {
  return em.findOne(
    OperatorTermAcceptance,
    { proposal: proposalId, operator: operatorId, status: 'ACCEPTED' },
    { orderBy: { decidedAt: 'DESC' } },
  );
}

/** Das propostas dadas, as que o operador já liberou com o termo. */
export async function acceptedProposalIds(
  em: EntityManager,
  operatorId: string,
  proposalIds: string[],
): Promise<Set<string>> {
  if (proposalIds.length === 0) return new Set();
  const rows = await em.find(
    OperatorTermAcceptance,
    { operator: operatorId, proposal: { $in: proposalIds }, status: 'ACCEPTED' },
    { fields: ['proposal'] },
  );
  return new Set(rows.map((row) => row.proposal.id));
}

/**
 * Links ainda em aberto de outros operadores deixam de valer: a proposta passou
 * para outro operador (troca de banco ou troca manual).
 */
export async function revokePendingOperatorTerms(
  em: EntityManager,
  proposalId: string,
  keepOperatorId?: string,
): Promise<void> {
  const pending: OperatorTermAcceptance[] = await em.find(OperatorTermAcceptance, {
    proposal: proposalId,
    status: 'PENDING',
    ...(keepOperatorId ? { operator: { $ne: keepOperatorId } } : {}),
  });
  for (const acceptance of pending) {
    acceptance.status = 'REVOKED';
    acceptance.decidedAt = new Date();
  }
}

/**
 * F21 (D13): o operador recebe só o resumo da proposta e o link do termo. Um
 * link em aberto e ainda válido é reaproveitado; senão, sai um novo. Quem já
 * confirmou o termo desta proposta recebe só o aviso de que ela voltou.
 */
/**
 * F44: valor da proposta nos avisos e na página do operador. A cotação de
 * Seguro Saúde não tem valor pedido: mostra as vidas, nunca "R$ 0,00".
 */
export function proposalValueLabel(proposal: CreditProposal): string {
  const lives: number | undefined = proposal.healthQuote?.livesCount;
  if (proposal.healthQuote) return lives ? `${lives} ${lives === 1 ? 'vida' : 'vidas'}` : '';
  // F52: o Refinanciamento chega sem valor; o operador define com o cliente.
  if (Number(proposal.requestedAmount) <= 0) return 'valor a definir';
  return toBrl(proposal.requestedAmount);
}

export async function issueOperatorTerm(
  em: EntityManager,
  proposal: CreditProposal,
  operator: Operator,
  options: { revokeOthers?: boolean; now?: Date } = {},
): Promise<OperatorTermIssue> {
  const now: Date = options.now ?? new Date();
  if (options.revokeOthers) await revokePendingOperatorTerms(em, proposal.id, operator.id);

  const summary = {
    operatorName: operator.fullName,
    code: proposal.code,
    productName: proposal.productSubclass?.name ?? proposal.product?.name ?? null,
    value: proposalValueLabel(proposal),
  };

  const accepted: OperatorTermAcceptance | null = await acceptedOperatorTerm(
    em,
    proposal.id,
    operator.id,
  );
  if (accepted) {
    return {
      acceptance: accepted,
      alreadyAccepted: true,
      message: operator.phone
        ? { phone: operator.phone, text: operator_proposal_returned_message(summary) }
        : null,
    };
  }

  let acceptance: OperatorTermAcceptance | null = await em.findOne(
    OperatorTermAcceptance,
    { proposal: proposal.id, operator: operator.id, status: 'PENDING' },
    { orderBy: { createdAt: 'DESC' } },
  );
  if (!acceptance || acceptance.isExpired(now)) {
    acceptance = OperatorTermAcceptance.create({
      token: randomBytes(24).toString('hex'),
      operator,
      proposal,
      now,
    });
    em.persist(acceptance);
    em.persist(
      ProposalEvent.create({
        proposal,
        type: PROPOSAL_EVENT_TYPES.OPERATOR_TERM_SENT,
        payload: {
          acceptanceId: acceptance.id,
          operatorId: operator.id,
          operatorName: operator.fullName,
          phone: operator.phone ?? null,
        },
      }),
    );
  }

  return {
    acceptance,
    alreadyAccepted: false,
    message: operator.phone
      ? {
          phone: operator.phone,
          text: operator_term_link_message({
            ...summary,
            url: operatorAcceptanceUrl(acceptance.token),
          }),
        }
      : null,
  };
}

export interface OperatorTermState {
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  /** Primeiro link enviado ao operador atual. */
  sentAt: string;
  decidedAt: string | null;
  /** Mais de 24 h sem a confirmação: alerta para o gestor. */
  overdue: boolean;
}

/**
 * F21: situação do termo do operador atual de cada proposta, para o painel.
 * Propostas sem operador, ou assumidas antes do termo existir, ficam de fora.
 */
export async function operatorTermStates(
  em: EntityManager,
  proposals: CreditProposal[],
  now: Date = new Date(),
): Promise<Map<string, OperatorTermState>> {
  const states: Map<string, OperatorTermState> = new Map();
  const withOperator: CreditProposal[] = proposals.filter((proposal) => proposal.operator);
  if (withOperator.length === 0) return states;

  const rows: OperatorTermAcceptance[] = await em.find(
    OperatorTermAcceptance,
    {
      proposal: { $in: withOperator.map((proposal) => proposal.id) },
      status: { $in: ['PENDING', 'ACCEPTED', 'DECLINED'] },
    },
    { orderBy: { createdAt: 'ASC' } },
  );

  for (const proposal of withOperator) {
    const mine: OperatorTermAcceptance[] = rows.filter(
      (row) => row.proposal.id === proposal.id && row.operator.id === proposal.operator?.id,
    );
    if (mine.length === 0) continue;
    const accepted: OperatorTermAcceptance | undefined = mine.find(
      (row) => row.status === 'ACCEPTED',
    );
    const last: OperatorTermAcceptance = mine[mine.length - 1];
    const status: OperatorTermState['status'] = accepted
      ? 'ACCEPTED'
      : last.status === 'DECLINED'
        ? 'DECLINED'
        : 'PENDING';
    const sentAt: Date = mine[0].createdAt;
    states.set(proposal.id, {
      status,
      sentAt: sentAt.toISOString(),
      decidedAt:
        (accepted ?? (status === 'DECLINED' ? last : undefined))?.decidedAt?.toISOString() ?? null,
      overdue:
        status !== 'ACCEPTED' &&
        OPERATOR_TERM_OPEN_STATUSES.includes(proposal.status) &&
        now.getTime() - sentAt.getTime() > OPERATOR_TERM_ALERT_MS,
    });
  }
  return states;
}
