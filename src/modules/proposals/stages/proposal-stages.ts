import type { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException } from '@nestjs/common';
import { Money } from '../../../value-objects/money.vo';
import { ProposalStatus, ProposalStatusEnum } from '../../../value-objects/proposal-status.vo';
import {
  HEALTH_STAGE_MESSAGES,
  type ProposalStage,
  proposal_code_label,
  STAGE_MESSAGES,
  type StageMessageVars,
} from '../../bot-flow/messages/bot-messages';
import { productLineLabel, toBrl } from '../../bot-flow/services/bot-flow.util';
import type { CreditProposal } from '../entities/credit-proposal.entity';
import { PROPOSAL_EVENT_TYPES, ProposalEvent } from '../entities/proposal-event.entity';

export interface StageNotice {
  phone: string;
  text: string;
  to: 'partner' | 'client';
  stage: ProposalStage;
}

/** F16: etapa avisada a cada status. Os outros (ex.: troca de banco) não avisam. */
export const STATUS_STAGES: Partial<Record<string, ProposalStage>> = {
  [ProposalStatusEnum.REVIEW]: 'IN_REVIEW',
  [ProposalStatusEnum.PENDING_INFO]: 'PENDING_DOCUMENTS',
  [ProposalStatusEnum.APPROVED]: 'APPROVED',
  [ProposalStatusEnum.CONTRACT_SENT]: 'CONTRACT_SENT',
  [ProposalStatusEnum.CREDIT_RELEASED]: 'CREDIT_RELEASED',
  [ProposalStatusEnum.REJECTED]: 'NOT_APPROVED',
  [ProposalStatusEnum.CANCELLED]: 'CANCELLED',
};

/** Etapas que o operador registra (bot e painel), com o rótulo do menu. */
export const OPERATOR_STAGES: { status: ProposalStatusEnum; key: string; label: string }[] = [
  { status: ProposalStatusEnum.REVIEW, key: '1', label: 'Em análise' },
  { status: ProposalStatusEnum.PENDING_INFO, key: '2', label: 'Documentos pendentes' },
  { status: ProposalStatusEnum.APPROVED, key: '3', label: 'Aprovada' },
  { status: ProposalStatusEnum.CONTRACT_SENT, key: '4', label: 'Contrato enviado' },
  { status: ProposalStatusEnum.CREDIT_RELEASED, key: '5', label: 'Crédito liberado' },
];

/** F24: rótulos do Seguro Saúde no lugar dos de crédito. */
export const HEALTH_STAGE_LABELS: Partial<Record<ProposalStatusEnum, string>> = {
  [ProposalStatusEnum.APPROVED]: 'Cotação enviada',
  [ProposalStatusEnum.CREDIT_RELEASED]: 'Plano ativo',
};

/** Proposta do Seguro Saúde (F24): tem as respostas da cotação e não tem valor. */
export function isHealthProposal(proposal: Pick<CreditProposal, 'healthQuote'>): boolean {
  return Boolean(proposal.healthQuote);
}

/** Etapas do operador com os rótulos do produto da proposta. */
export function operatorStagesFor(
  proposal: Pick<CreditProposal, 'healthQuote'>,
): { status: ProposalStatusEnum; key: string; label: string }[] {
  if (!isHealthProposal(proposal)) return OPERATOR_STAGES;
  return OPERATOR_STAGES.map((stage) => ({
    ...stage,
    label: HEALTH_STAGE_LABELS[stage.status] ?? stage.label,
  }));
}

export interface StageInput {
  /** Valor aprovado (etapa "Aprovada"). Sem ele, vale o valor pedido. */
  approvedAmount?: string | number;
  /** Lista de documentos (etapa "Documentos pendentes"). */
  documents?: string;
  actor?: string;
  operatorId?: string;
}

function firstName(name: string | null | undefined): string {
  return (name ?? '').trim().split(/\s+/)[0] ?? '';
}

/** Telefone do cliente para os avisos: do sócio (PJ, F28) ou do próprio cliente. */
export function clientNoticePhone(proposal: CreditProposal): string | null {
  return proposal.responsiblePhone || proposal.client?.phone || null;
}

function brl(value: string | null | undefined): string {
  return value ? toBrl(value) : '';
}

function stageVars(proposal: CreditProposal): StageMessageVars {
  const corporate: boolean = proposal.client?.personType === 'CORPORATE';
  const clientName: string =
    corporate && proposal.responsibleName
      ? proposal.responsibleName
      : (proposal.client?.name ?? '');
  return {
    cliente: firstName(clientName) || 'cliente',
    parceiro: firstName(proposal.partner?.name) || 'parceiro',
    codigo: proposal_code_label(proposal.code),
    // Mesmo nome do menu do bot (ex.: "Refinanciamento de veículo", não o da subclasse).
    produto:
      productLineLabel(proposal.productSubclass?.code, proposal.productSubclass?.name) ??
      proposal.product?.name ??
      'crédito',
    // F52: sem valor pedido (Refinanciamento), nunca "R$ 0,00".
    valor: Number(proposal.requestedAmount) > 0 ? brl(proposal.requestedAmount) : '',
    valorAprovado: brl(proposal.approvedAmount ?? proposal.requestedAmount),
    documentos: proposal.pendingDocuments?.trim() || 'documentos complementares',
    semParceiro: !proposal.partner,
  };
}

/**
 * F16 (D10): avisos de uma etapa para o parceiro que indicou e para o cliente.
 * Proposta sem parceiro (criada no painel): só o cliente recebe.
 */
export function stageNotices(proposal: CreditProposal, stage: ProposalStage): StageNotice[] {
  const vars: StageMessageVars = stageVars(proposal);
  const texts =
    (isHealthProposal(proposal) ? HEALTH_STAGE_MESSAGES[stage] : undefined) ??
    STAGE_MESSAGES[stage];
  const notices: StageNotice[] = [];
  if (proposal.partner?.phone) {
    notices.push({
      phone: proposal.partner.phone,
      text: texts.partner(vars),
      to: 'partner',
      stage,
    });
  }
  const clientPhone: string | null = clientNoticePhone(proposal);
  if (clientPhone) {
    notices.push({ phone: clientPhone, text: texts.client(vars), to: 'client', stage });
  }
  return notices;
}

/** Guarda cada aviso no histórico da proposta (data, número e texto). */
export function recordNotices(
  em: EntityManager,
  proposal: CreditProposal,
  notices: StageNotice[],
): void {
  for (const notice of notices) {
    em.persist(
      ProposalEvent.create({
        proposal,
        type: PROPOSAL_EVENT_TYPES.NOTICE_SENT,
        payload: { stage: notice.stage, to: notice.to, phone: notice.phone, text: notice.text },
      }),
    );
  }
}

/** Avisos de uma etapa, já registrados no histórico. */
export function noticeStage(
  em: EntityManager,
  proposal: CreditProposal,
  stage: ProposalStage,
): StageNotice[] {
  const notices: StageNotice[] = stageNotices(proposal, stage);
  recordNotices(em, proposal, notices);
  return notices;
}

/**
 * F16: muda a etapa da proposta, registra no histórico e devolve os avisos
 * para enviar depois do commit. A mesma etapa de novo não muda nada nem
 * reenvia; transição fora da ordem é recusada.
 */
export function changeStage(
  em: EntityManager,
  proposal: CreditProposal,
  target: ProposalStatusEnum,
  input: StageInput = {},
): StageNotice[] {
  const current: ProposalStatus = ProposalStatus.create(proposal.status);
  if (current.value === target) return [];

  const documents: string = input.documents?.trim() ?? '';
  if (target === ProposalStatusEnum.PENDING_INFO && !documents) {
    throw new BadRequestException('Informe os documentos pendentes.');
  }
  let approved: string | undefined;
  const health: boolean = isHealthProposal(proposal);
  // F24: "Cotação enviada" não tem valor aprovado.
  if (!health && target === ProposalStatusEnum.APPROVED && input.approvedAmount !== undefined) {
    const money: Money = Money.create(input.approvedAmount);
    if (Number(money.toString()) <= 0) throw new BadRequestException('Valor aprovado inválido.');
    approved = money.toString();
  }

  // F52: sem valor pedido, a aprovação só vale com o valor que o banco aprovou.
  if (
    !health &&
    target === ProposalStatusEnum.APPROVED &&
    !approved &&
    Number(proposal.approvedAmount ?? proposal.requestedAmount) <= 0
  ) {
    throw new BadRequestException('Informe o valor aprovado.');
  }

  const next: ProposalStatus = current.transitionTo(target);
  proposal.status = next.toString();
  proposal.updatedAt = new Date();
  if (target === ProposalStatusEnum.PENDING_INFO)
    proposal.pendingDocuments = documents.slice(0, 1000);
  if (target === ProposalStatusEnum.APPROVED && !health) {
    proposal.approvedAmount = approved ?? proposal.approvedAmount ?? proposal.requestedAmount;
  }

  em.persist(
    ProposalEvent.create({
      proposal,
      type: PROPOSAL_EVENT_TYPES.STATUS_CHANGED,
      payload: {
        from: current.toString(),
        to: next.toString(),
        actor: input.actor ?? null,
        operatorId: input.operatorId ?? null,
        ...(target === ProposalStatusEnum.PENDING_INFO
          ? { documents: proposal.pendingDocuments }
          : {}),
        ...(target === ProposalStatusEnum.APPROVED && !health
          ? { approvedAmount: proposal.approvedAmount }
          : {}),
      },
    }),
  );

  const stage: ProposalStage | undefined = STATUS_STAGES[next.toString()];
  return stage ? noticeStage(em, proposal, stage) : [];
}
