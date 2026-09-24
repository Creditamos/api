import { describe, expect, it } from 'bun:test';
import type { EntityRepository } from '@mikro-orm/core';
import type { EntityManager } from '@mikro-orm/postgresql';
import type { CreditProposal } from '../entities/credit-proposal.entity';
import type { ProposalEvent } from '../entities/proposal-event.entity';
import { type FnaiProposalResult, FnaiService } from './fnai.service';

interface HarnessOptions {
  proposal?: CreditProposal | null;
  decisionEvent?: ProposalEvent | null;
  timeline?: ProposalEvent[];
}

function buildApprovedProposal(): CreditProposal {
  return {
    id: 'proposal-00000000-0000-0000-0000-000000000001',
    externalKey: 'CT-REF-1',
    status: 'APPROVED',
    requestedAmount: '10000.00',
    downPayment: '2000.00',
    assetType: '02',
    licensePlate: 'BRA2E19',
    portalResponse: {
      decision: 'PRE_APPROVED',
      reference: 'CT-REF-1',
      preApprovedLimit: '12000.00',
    },
    preApprovedLimit: '12000.00',
    acceptedAt: new Date('2026-09-23T10:00:00.000Z'),
    client: {
      name: 'José da Silva',
      documentNumber: '11144477735',
      personType: 'INDIVIDUAL',
      phone: '5511999991111',
      email: 'jose@example.com',
    } as CreditProposal['client'],
    product: {
      code: '001',
      name: 'CDC',
      supplier: { name: 'Itaú' },
    } as CreditProposal['product'],
    operator: {
      code: 'OP-001',
      fullName: 'Ana Souza',
      cpf: '39053344705',
      region: 'SP-Capital',
    } as CreditProposal['operator'],
  } as unknown as CreditProposal;
}

function buildPendingProposal(): CreditProposal {
  return {
    id: 'proposal-00000000-0000-0000-0000-000000000002',
    externalKey: 'CT-REF-2',
    status: 'AWAITING_OPERATOR',
    requestedAmount: '50000.00',
    downPayment: null,
    assetType: '02',
    licensePlate: null,
    portalResponse: { decision: 'PRE_APPROVED', reference: 'CT-REF-2' },
    preApprovedLimit: '52000.00',
    acceptedAt: new Date('2026-09-23T11:00:00.000Z'),
    client: {
      name: 'Maria Souza',
      documentNumber: '39053344705',
      personType: 'INDIVIDUAL',
      phone: '5511999992222',
      email: 'maria@example.com',
    } as CreditProposal['client'],
    product: {
      code: '002',
      name: 'Financiamento',
      supplier: { name: 'Bradesco' },
    } as CreditProposal['product'],
    operator: undefined,
  } as unknown as CreditProposal;
}

function buildDecisionEvent(): ProposalEvent {
  return {
    type: 'OPERATOR_DECISION',
    createdAt: new Date('2026-09-23T12:30:00.000Z'),
  } as unknown as ProposalEvent;
}

function buildTimeline(): ProposalEvent[] {
  return [
    'PROPOSAL_CREATED',
    'ACCEPTANCE_SENT',
    'CLIENT_ACCEPTED',
    'SUBMITTED_TO_PORTAL',
    'PORTAL_RESPONSE',
    'OPERATOR_ASSIGNED',
    'OPERATOR_DECISION',
  ].map(
    (type, index) =>
      ({
        type,
        createdAt: new Date(`2026-09-23T0${index}:00:00.000Z`),
      }) as unknown as ProposalEvent,
  );
}

function buildService(options: HarnessOptions = {}): FnaiService {
  const proposalRepo: EntityRepository<CreditProposal> = {
    findOne: async () => options.proposal ?? null,
  } as unknown as EntityRepository<CreditProposal>;

  const em = {
    findOne: async () => options.decisionEvent ?? null,
    find: async () => options.timeline ?? [],
  } as unknown as EntityManager;

  return new FnaiService(proposalRepo, em);
}

describe('FnaiService', () => {
  it('returns null when no proposal matches the external key', async () => {
    const service = buildService({ proposal: null });
    const result: FnaiProposalResult | null = await service.getProposalResult('CT-UNKNOWN');
    expect(result).toBeNull();
  });

  it('returns the full result with decision and timeline for an approved proposal', async () => {
    const service = buildService({
      proposal: buildApprovedProposal(),
      decisionEvent: buildDecisionEvent(),
      timeline: buildTimeline(),
    });

    const result: FnaiProposalResult | null = await service.getProposalResult('CT-REF-1');

    expect(result).not.toBeNull();
    if (!result) {
      return;
    }

    expect(result.status).toBe('APPROVED');
    expect(result.result).toBe('approved');
    expect(result.portalDecision).toBe('PRE_APPROVED');
    expect(result.preApprovedLimit).toBe('12000.00');
    expect(result.decision?.code).toBe('OP-001');
    expect(result.decision?.fullName).toBe('Ana Souza');
    expect(result.decision?.region).toBe('SP-Capital');
    expect(result.decision?.decidedAt).toBe('2026-09-23T12:30:00.000Z');
    expect(result.client.documentNumber).toBe('11144477735');
    expect(result.product.supplierName).toBe('Itaú');
    expect(result.timeline.length).toBe(7);
    expect(result.timeline[0].type).toBe('PROPOSAL_CREATED');
    expect(result.timeline[6].type).toBe('OPERATOR_DECISION');
  });

  it('reports pending for an awaiting-operator proposal without decision', async () => {
    const service = buildService({
      proposal: buildPendingProposal(),
      timeline: buildTimeline(),
    });

    const result: FnaiProposalResult | null = await service.getProposalResult('CT-REF-2');

    expect(result).not.toBeNull();
    if (!result) {
      return;
    }

    expect(result.status).toBe('AWAITING_OPERATOR');
    expect(result.result).toBe('pending');
    expect(result.portalDecision).toBe('PRE_APPROVED');
    expect(result.decision).toBeNull();
    expect(result.assetTypeLabel).toBeDefined();
  });
});
