import { describe, expect, it } from 'bun:test';
import type { CreditProposal } from '../../proposals/entities/credit-proposal.entity';
import {
  buildProposalOutcomeNotifications,
  type ProposalOutcomeNotification,
} from './proposal-outcome.notifier';

type ProposalOverrides = Partial<CreditProposal> & {
  clientOverrides?: Partial<CreditProposal['client']>;
  partnerOverrides?: Partial<CreditProposal['client']['masterAgent']>;
};

function buildProposal(overrides: ProposalOverrides = {}): CreditProposal {
  const { clientOverrides = {}, partnerOverrides = {}, ...proposal } = overrides;

  const partner = {
    name: 'Roberto Parceiro',
    phone: '5521988880000',
    ...partnerOverrides,
  } as CreditProposal['client']['masterAgent'];

  const client = {
    name: 'José da Silva',
    documentNumber: '11144477735',
    personType: 'INDIVIDUAL',
    masterAgent: partner,
    ...clientOverrides,
  } as CreditProposal['client'];

  return {
    id: 'proposal-00000000-0000-0000-0000-000000000001',
    externalKey: 'CT-REF-1',
    status: 'APPROVED',
    requestedAmount: '10000.00',
    responsiblePhone: '5511999991111',
    client,
    ...proposal,
  } as unknown as CreditProposal;
}

describe('buildProposalOutcomeNotifications', () => {
  it('notifies the client and the partner when a proposal is approved', () => {
    const notifications: ProposalOutcomeNotification[] = buildProposalOutcomeNotifications(
      buildProposal(),
    );

    expect(notifications).toHaveLength(2);
    expect(notifications.map((n) => n.phone)).toEqual(['5511999991111', '5521988880000']);
    expect(notifications[0].text).toContain('R$ 10.000,00');
    expect(notifications[0].text).toContain('foi aprovada');
    expect(notifications[1].text).toContain('Roberto Parceiro');
    expect(notifications[1].text).toContain('aprovada.');
  });

  it('notifies only the partner when the client has no responsible phone', () => {
    const notifications: ProposalOutcomeNotification[] = buildProposalOutcomeNotifications(
      buildProposal({ responsiblePhone: undefined }),
    );

    expect(notifications).toHaveLength(1);
    expect(notifications[0].phone).toBe('5521988880000');
    expect(notifications[0].text).toContain('aprovada.');
  });

  it('notifies the client and the partner when a proposal is rejected', () => {
    const notifications: ProposalOutcomeNotification[] = buildProposalOutcomeNotifications(
      buildProposal({ status: 'REJECTED' }),
    );

    expect(notifications).toHaveLength(2);
    expect(notifications[0].phone).toBe('5511999991111');
    expect(notifications[0].text).toContain('não foi aprovada');
    expect(notifications[1].text).toContain('não aprovada');
  });

  it('notifies only the partner when awaiting more information', () => {
    const notifications: ProposalOutcomeNotification[] = buildProposalOutcomeNotifications(
      buildProposal({ status: 'PENDING_INFO' }),
    );

    expect(notifications).toHaveLength(1);
    expect(notifications[0].phone).toBe('5521988880000');
    expect(notifications[0].text).toContain('aguardando informações');
  });

  it('notifies only the client when the proposal has no partner', () => {
    const notifications: ProposalOutcomeNotification[] = buildProposalOutcomeNotifications(
      buildProposal({ partnerOverrides: { name: undefined, phone: undefined } }),
    );

    expect(notifications).toHaveLength(1);
    expect(notifications[0].phone).toBe('5511999991111');
  });

  it('returns nothing for non-terminal statuses', () => {
    expect(
      buildProposalOutcomeNotifications(buildProposal({ status: 'AWAITING_OPERATOR' })),
    ).toEqual([]);
    expect(buildProposalOutcomeNotifications(buildProposal({ status: 'REVIEW' }))).toEqual([]);
  });
});
