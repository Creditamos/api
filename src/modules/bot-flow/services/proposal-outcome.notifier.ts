import type { CreditProposal } from '../../proposals/entities/credit-proposal.entity';
import {
  proposal_client_approved_message,
  proposal_client_rejected_message,
  proposal_partner_outcome_message,
} from '../messages/bot-messages';
import { toBrl } from './bot-flow.util';

export interface ProposalOutcomeNotification {
  phone: string;
  text: string;
}

const OUTCOME_LABELS: Record<string, string> = {
  APPROVED: 'aprovada',
  REJECTED: 'não aprovada',
  PENDING_INFO: 'aguardando informações',
};

/**
 * Monta as notificações de WhatsApp do desfecho de uma proposta.
 *
 * Quando a proposta chega a um estado que encerra a jornada (`APPROVED`,
 * `REJECTED`) ou exige novas informações (`PENDING_INFO`), o cliente final e o
 * parceiro indicador (o partner que abriu a solicitação pelo bot) recebem o
 * resultado. O envio é de responsabilidade de quem chamou, sempre após o
 * commit da transação que gravou a decisão.
 */
export function buildProposalOutcomeNotifications(
  proposal: CreditProposal,
): ProposalOutcomeNotification[] {
  const label: string | undefined = OUTCOME_LABELS[proposal.status];

  if (!label) {
    return [];
  }

  const notifications: ProposalOutcomeNotification[] = [];
  const value: string = toBrl(proposal.requestedAmount);
  const clientName: string = proposal.client.name;
  const clientPhone: string | undefined = proposal.responsiblePhone;
  const partner: (typeof proposal.client)['masterAgent'] | undefined = proposal.client.masterAgent;

  if (proposal.status === 'APPROVED' && clientPhone) {
    notifications.push({
      phone: clientPhone,
      text: proposal_client_approved_message(clientName, value),
    });
  }

  if (proposal.status === 'REJECTED' && clientPhone) {
    notifications.push({
      phone: clientPhone,
      text: proposal_client_rejected_message(clientName, value),
    });
  }

  if (partner?.name && partner.phone) {
    notifications.push({
      phone: partner.phone,
      text: proposal_partner_outcome_message(partner.name, clientName, value, label),
    });
  }

  return notifications;
}
