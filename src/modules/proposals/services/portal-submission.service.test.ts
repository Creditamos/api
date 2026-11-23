import { describe, expect, it } from 'bun:test';
import type { EntityRepository } from '@mikro-orm/core';
import type { EntityManager } from '@mikro-orm/postgresql';
import type {
  BankPortalClient,
  PortalPreAnalysisResponse,
} from '../../bank-portal/providers/bank-portal.interface';
import { FakeBankPortalClient } from '../../bank-portal/providers/fake-bank-portal.client';
import type { CreditProposal } from '../entities/credit-proposal.entity';
import { PortalSubmissionService, type SubmissionResult } from './portal-submission.service';

function buildProposal(overrides: Partial<CreditProposal> = {}): CreditProposal {
  return {
    id: 'proposal-00000000-0000-0000-0000-000000000001',
    status: 'SUBMITTED',
    requestedAmount: '10000.00',
    downPayment: null,
    assetType: '02',
    licensePlate: 'BRA2E19',
    externalKey: null,
    portalResponse: undefined,
    updatedAt: new Date(),
    client: {
      documentNumber: '11144477735',
      name: 'José da Silva',
      personType: 'INDIVIDUAL',
    } as CreditProposal['client'],
    product: {
      code: '001',
      name: 'CDC',
      supplier: { id: 'sup-00000000-0000-0000-0000-000000000341', name: 'Itaú' },
    } as CreditProposal['product'],
    ...overrides,
  } as unknown as CreditProposal;
}

interface HarnessOptions {
  client?: BankPortalClient;
  count?: number;
  operators?: unknown[];
  creditamosSupplier?: unknown;
  creditamosOperators?: unknown[];
  persistedEntities?: unknown[];
}

function buildService(options: HarnessOptions = {}): PortalSubmissionService {
  const client: BankPortalClient = options.client ?? {
    submitForPreAnalysis: async (): Promise<PortalPreAnalysisResponse> => ({
      decision: 'PRE_APPROVED',
      reference: 'CT-REF-1',
      preApprovedLimit: '10000.00',
    }),
  };

  const em = {
    count: async (): Promise<number> => options.count ?? 0,
    find: async (_entity: unknown, filter: Record<string, unknown>): Promise<unknown[]> => {
      if (filter && filter.supplier === 'sup-creditamos-001') {
        return options.creditamosOperators ?? [];
      }
      return options.operators ?? [];
    },
    findOne: async (_entity: unknown, filter: Record<string, unknown>): Promise<unknown> => {
      if (filter && filter.code === '001') {
        return (
          options.creditamosSupplier ?? {
            id: 'sup-creditamos-001',
            code: '001',
            name: 'Banco Creditamos',
          }
        );
      }
      return null;
    },
    persist: (entity: unknown): unknown => {
      options.persistedEntities?.push(entity);
      return undefined;
    },
  } as unknown as EntityManager;

  const proposalRepo: EntityRepository<CreditProposal> = {
    find: async () => [],
  } as unknown as EntityRepository<CreditProposal>;

  return new PortalSubmissionService(proposalRepo, client, em);
}

describe('PortalSubmissionService', () => {
  it('skips proposals when the portal integration is disabled', async () => {
    const service = buildService();
    const previous = process.env.PORTAL_ENABLED;
    process.env.PORTAL_ENABLED = 'false';

    try {
      const result: SubmissionResult = await service.submitForPreAnalysis(buildProposal());
      expect(result).toEqual({ submitted: false, reason: 'disabled' });
    } finally {
      if (previous === undefined) {
        delete process.env.PORTAL_ENABLED;
      } else {
        process.env.PORTAL_ENABLED = previous;
      }
    }
  });

  it('skips proposals whose status is not SUBMITTED', async () => {
    const service = buildService();
    const result: SubmissionResult = await service.submitForPreAnalysis(
      buildProposal({ status: 'AWAITING_ACCEPTANCE' }),
    );
    expect(result).toEqual({ submitted: false, reason: 'invalid-status' });
  });

  it('skips proposals already submitted to the portal', async () => {
    const service = buildService({ count: 1 });
    const result: SubmissionResult = await service.submitForPreAnalysis(buildProposal());
    expect(result).toEqual({ submitted: false, reason: 'already-submitted' });
  });

  it('moves a pre-approved proposal to AWAITING_OPERATOR and stores the response', async () => {
    const proposal = buildProposal();
    const service = buildService();

    const result: SubmissionResult = await service.submitForPreAnalysis(proposal);

    expect(result).toEqual({
      submitted: true,
      decision: 'PRE_APPROVED',
      status: 'AWAITING_OPERATOR',
      reference: 'CT-REF-1',
    });
    expect(proposal.externalKey).toBe('CT-REF-1');
    expect(proposal.status).toBe('AWAITING_OPERATOR');
    expect(proposal.preApprovedLimit).toBe('10000.00');
    expect(proposal.portalResponse?.decision).toBe('PRE_APPROVED');
  });

  it('assigns a regional operator of the supplier and returns a WhatsApp notification', async () => {
    const operators: unknown[] = [
      {
        id: 'op-00000000-0000-0000-0000-000000000002',
        code: 'OP-002',
        cpf: '39053344705',
        fullName: 'Ana Souza',
        phone: '5511999994000',
        region: 'SP-Capital',
      },
      {
        id: 'op-00000000-0000-0000-0000-000000000001',
        code: 'OP-001',
        cpf: '69257541916',
        fullName: 'Bruno Costa',
        phone: null,
        region: null,
      },
    ];

    const proposal = buildProposal();
    const service = buildService({ operators });

    const result: SubmissionResult = await service.submitForPreAnalysis(proposal);

    expect(result.submitted).toBe(true);
    if (result.submitted) {
      expect(result.notify?.phone).toBe('5511999994000');
      expect(result.notify?.text).toContain('Ana Souza');
      expect(result.notify?.text).toContain('José da Silva');
    }
    expect(proposal.operator).toBeDefined();
    expect(proposal.operator?.id).toBe('op-00000000-0000-0000-0000-000000000002');
  });

  it('keeps the proposal unassigned and without notification when no operator exists', async () => {
    const proposal = buildProposal();
    const service = buildService();

    const result: SubmissionResult = await service.submitForPreAnalysis(proposal);

    expect(result.submitted).toBe(true);
    if (result.submitted) {
      expect(result.notify).toBeUndefined();
    }
    expect(proposal.operator).toBeUndefined();
  });

  it('moves a denied proposal to REJECTED', async () => {
    const proposal = buildProposal();
    const service = buildService({
      client: {
        submitForPreAnalysis: async (): Promise<PortalPreAnalysisResponse> => ({
          decision: 'DENIED',
          reference: 'CT-DENIED',
          note: 'Valor acima do limite',
        }),
      },
    });

    const result: SubmissionResult = await service.submitForPreAnalysis(proposal);

    expect(result).toEqual({
      submitted: true,
      decision: 'DENIED',
      status: 'REJECTED',
      reference: 'CT-DENIED',
    });
    expect(proposal.status).toBe('REJECTED');
    expect(proposal.portalResponse?.note).toBe('Valor acima do limite');
  });

  it('moves a pending proposal to PENDING_INFO', async () => {
    const proposal = buildProposal();
    const service = buildService({
      client: {
        submitForPreAnalysis: async (): Promise<PortalPreAnalysisResponse> => ({
          decision: 'PENDING',
          reference: 'CT-PENDING',
        }),
      },
    });

    const result: SubmissionResult = await service.submitForPreAnalysis(proposal);

    expect(result).toEqual({
      submitted: true,
      decision: 'PENDING',
      status: 'PENDING_INFO',
      reference: 'CT-PENDING',
    });
    expect(proposal.status).toBe('PENDING_INFO');
  });

  it('dispatches a twin proposal to Banco Creditamos and notifies its operator (Giuliano / Vanessa)', async () => {
    const persistedEntities: unknown[] = [];
    const creditamosOperators = [
      {
        id: 'op-giuliano',
        code: 'OP-006',
        cpf: '14796389865',
        fullName: 'Giuliano Gomes',
        phone: '5511911700360',
        region: 'SP-Capital',
      },
      {
        id: 'op-vanessa',
        code: 'OP-007',
        cpf: '26530622837',
        fullName: 'Vanessa Lopes Monteacutti',
        phone: '5519984469656',
        region: 'SP-Interior',
      },
    ];

    const proposal = buildProposal();
    const service = buildService({
      creditamosOperators,
      persistedEntities,
    });

    const result = await service.submitForPreAnalysis(proposal);

    expect(result.submitted).toBe(true);
    if (result.submitted) {
      expect(result.extraNotifications).toBeDefined();
      expect(result.extraNotifications?.length).toBe(1);
      expect(result.extraNotifications?.[0].phone).toBe('5511911700360');
      expect(result.extraNotifications?.[0].text).toContain('Giuliano Gomes');
    }

    const creditamosProposal = persistedEntities.find((e: unknown) => {
      const cp = e as CreditProposal;
      return cp.supplier?.code === '001' || cp.supplier?.name === 'Banco Creditamos';
    }) as CreditProposal | undefined;

    expect(creditamosProposal).toBeDefined();
    expect(creditamosProposal?.requestedAmount).toBe('10000.00');
    expect(creditamosProposal?.operator?.id).toBe('op-giuliano');
  });
});

describe('FakeBankPortalClient', () => {
  it('pre-approves amounts below the configured limit', async () => {
    const fakeClient: BankPortalClient = new FakeBankPortalClient();

    const response: PortalPreAnalysisResponse = await fakeClient.submitForPreAnalysis({
      proposalId: 'proposal-1',
      externalKey: 'CT-X',
      client: { documentNumber: '11144477735', name: 'Teste', personType: 'INDIVIDUAL' },
      product: { code: '001', name: 'CDC', supplierName: 'Itaú' },
      requestedAmount: '10000.00',
      downPayment: '2000.00',
      assetType: '02',
      licensePlate: null,
    });

    expect(response.decision).toBe('PRE_APPROVED');
    expect(response.preApprovedLimit).toBe('10000.00');
    expect(response.reference.startsWith('CT-')).toBe(true);
  });

  it('denies amounts above the configured limit', async () => {
    const fakeClient: BankPortalClient = new FakeBankPortalClient();
    const previous = process.env.PORTAL_FAKE_MAX_AMOUNT;
    process.env.PORTAL_FAKE_MAX_AMOUNT = '500.00';

    try {
      const response: PortalPreAnalysisResponse = await fakeClient.submitForPreAnalysis({
        proposalId: 'proposal-1',
        externalKey: null,
        client: { documentNumber: '11144477735', name: 'Teste', personType: 'INDIVIDUAL' },
        product: { code: '001', name: 'CDC', supplierName: 'Itaú' },
        requestedAmount: '10000.00',
        downPayment: null,
        assetType: null,
        licensePlate: null,
      });

      expect(response.decision).toBe('DENIED');
    } finally {
      if (previous === undefined) {
        delete process.env.PORTAL_FAKE_MAX_AMOUNT;
      } else {
        process.env.PORTAL_FAKE_MAX_AMOUNT = previous;
      }
    }
  });
});
