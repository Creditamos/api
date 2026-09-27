import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ProposalStatus, ProposalStatusEnum } from '../../../value-objects/proposal-status.vo';
import { loadBankPortalConfig } from '../../bank-portal/bank-portal.config';
import {
  BANK_PORTAL_CLIENT,
  type BankPortalClient,
  type PortalDecision,
  type PortalPreAnalysisRequest,
  type PortalPreAnalysisResponse,
} from '../../bank-portal/providers/bank-portal.interface';
import { operator_new_proposal_message } from '../../bot-flow/messages/bot-messages';
import { toBrl } from '../../bot-flow/services/bot-flow.util';
import { Operator } from '../../operators/entities/operator.entity';
import { CreditProposal } from '../entities/credit-proposal.entity';
import { PROPOSAL_EVENT_TYPES, ProposalEvent } from '../entities/proposal-event.entity';

export interface SubmissionNotification {
  phone: string;
  text: string;
}

export type SubmissionResult =
  | { submitted: false; reason: 'disabled' | 'invalid-status' | 'already-submitted' }
  | {
      submitted: true;
      decision: PortalDecision;
      status: string;
      reference: string;
      notify?: SubmissionNotification;
    };

/**
 * Envio da proposta aceita para a pré-análise do portal do banco.
 *
 * Regras de idempotência: só processa propostas `SUBMITTED` e que ainda não
 * registraram o evento `SUBMITTED_TO_PORTAL`. Com o portal habilitado, o
 * desfecho da pré-análise move a proposta:
 * - `PRE_APPROVED` → `AWAITING_OPERATOR` (aguarda a decisão do operador da
 *   região);
 * - `PENDING` → `PENDING_INFO` (precisa de mais informações);
 * - `DENIED` → `REJECTED`.
 *
 * A referência retornada pelo portal é armazenada em `externalKey` e o
 * `portalResponse` preserva a decisão completa para auditoria no painel.
 */
@Injectable()
export class PortalSubmissionService {
  private readonly logger: Logger = new Logger(PortalSubmissionService.name);

  public constructor(
    @InjectRepository(CreditProposal)
    private readonly proposalRepo: EntityRepository<CreditProposal>,
    @Inject(BANK_PORTAL_CLIENT) private readonly portalClient: BankPortalClient,
    private readonly em: EntityManager,
  ) {}

  public async submitForPreAnalysis(
    proposal: CreditProposal,
    em: EntityManager = this.em,
  ): Promise<SubmissionResult> {
    const config = loadBankPortalConfig();

    if (!config.enabled) {
      return { submitted: false, reason: 'disabled' };
    }

    const status: ProposalStatus = ProposalStatus.create(proposal.status);
    if (!status.isSubmitted()) {
      return { submitted: false, reason: 'invalid-status' };
    }

    const alreadySubmitted: number = await em.count(ProposalEvent, {
      proposal: proposal.id,
      type: PROPOSAL_EVENT_TYPES.SUBMITTED_TO_PORTAL,
    });
    if (alreadySubmitted > 0) {
      return { submitted: false, reason: 'already-submitted' };
    }

    const request: PortalPreAnalysisRequest = {
      proposalId: proposal.id,
      externalKey: proposal.externalKey ?? null,
      client: {
        documentNumber: proposal.client.documentNumber,
        name: proposal.client.name,
        personType: proposal.client.personType,
      },
      product: {
        code: proposal.product?.code ?? null,
        name: proposal.product?.name ?? null,
        supplierName: proposal.supplier?.name ?? proposal.product?.supplier?.name ?? null,
      },
      requestedAmount: proposal.requestedAmount,
      downPayment: proposal.downPayment ?? null,
      assetType: proposal.assetType ?? null,
      licensePlate: proposal.licensePlate ?? null,
    };

    const response = await this.portalClient.submitForPreAnalysis(request);

    proposal.externalKey = response.reference;
    proposal.portalResponse = {
      decision: response.decision,
      reference: response.reference,
      preApprovedLimit: response.preApprovedLimit ?? null,
      note: response.note ?? null,
    };
    proposal.updatedAt = new Date();

    em.persist(
      ProposalEvent.create({
        proposal,
        type: PROPOSAL_EVENT_TYPES.SUBMITTED_TO_PORTAL,
        payload: { reference: response.reference, submittedAt: new Date().toISOString() },
      }),
    );

    const current: ProposalStatus = ProposalStatus.create(proposal.status);

    switch (response.decision) {
      case 'PRE_APPROVED': {
        if (response.preApprovedLimit) {
          proposal.preApprovedLimit = response.preApprovedLimit;
        }
        const next: ProposalStatus = current.transitionTo(ProposalStatusEnum.AWAITING_OPERATOR);
        proposal.status = next.toString();
        this.persistResponseEvent(em, proposal, response);

        const operator: Operator | null = await this.assignOperator(em, proposal);
        let notify: SubmissionNotification | undefined;

        if (operator) {
          proposal.operator = operator;
          em.persist(
            ProposalEvent.create({
              proposal,
              type: PROPOSAL_EVENT_TYPES.OPERATOR_ASSIGNED,
              payload: {
                operatorId: operator.id,
                operatorCpf: operator.cpf,
                operatorName: operator.fullName,
                region: operator.region ?? null,
              },
            }),
          );

          if (operator.phone) {
            notify = {
              phone: operator.phone,
              text: operator_new_proposal_message(
                operator.fullName,
                proposal.client.name,
                toBrl(proposal.requestedAmount),
              ),
            };
          }
        }

        return {
          submitted: true,
          decision: response.decision,
          status: next.toString(),
          reference: response.reference,
          notify,
        };
      }
      case 'PENDING': {
        const next: ProposalStatus = current.transitionTo(ProposalStatusEnum.PENDING_INFO);
        proposal.status = next.toString();
        this.persistResponseEvent(em, proposal, response);
        return {
          submitted: true,
          decision: response.decision,
          status: next.toString(),
          reference: response.reference,
        };
      }
      case 'DENIED': {
        const next: ProposalStatus = current.transitionTo(ProposalStatusEnum.REJECTED);
        proposal.status = next.toString();
        this.persistResponseEvent(em, proposal, response);
        return {
          submitted: true,
          decision: response.decision,
          status: next.toString(),
          reference: response.reference,
        };
      }
    }
  }

  public async processPendingSubmissions(
    limit: number = 50,
    onNotify?: (notification: SubmissionNotification) => void | Promise<void>,
  ): Promise<number> {
    const config = loadBankPortalConfig();
    if (!config.enabled) {
      return 0;
    }

    const proposals: CreditProposal[] = await this.proposalRepo.find(
      { status: ProposalStatusEnum.SUBMITTED },
      {
        populate: ['client', 'product', 'product.supplier', 'supplier'],
        limit,
        orderBy: { createdAt: 'ASC' },
      },
    );

    const notifications: SubmissionNotification[] = [];

    let count: number = 0;

    for (const proposal of proposals) {
      await this.em.transactional(async (em) => {
        const loaded: CreditProposal | null = await em.findOne(
          CreditProposal,
          { id: proposal.id },
          { populate: ['client', 'product', 'product.supplier', 'supplier'] },
        );
        if (!loaded) {
          return;
        }

        const result: SubmissionResult = await this.submitForPreAnalysis(loaded, em);
        if (result.submitted) {
          count += 1;
          if (result.notify) {
            notifications.push(result.notify);
          }
        }
      });
    }

    if (count > 0) {
      this.logger.log(`Submitted ${count} proposal(s) for portal pre-analysis`);
    }

    if (onNotify) {
      for (const notification of notifications) {
        await onNotify(notification);
      }
    }

    return count;
  }

  private async assignOperator(
    em: EntityManager,
    proposal: CreditProposal,
  ): Promise<Operator | null> {
    const supplierId: string | undefined = proposal.supplier?.id ?? proposal.product?.supplier?.id;

    if (!supplierId) {
      return null;
    }

    const candidates: Operator[] = await em.find(
      Operator,
      { supplier: supplierId, isActive: true },
      { orderBy: { code: 'ASC' } },
    );

    if (candidates.length === 0) {
      return null;
    }

    return candidates.find((candidate) => candidate.region) ?? candidates[0];
  }

  private persistResponseEvent(
    em: EntityManager,
    proposal: CreditProposal,
    response: PortalPreAnalysisResponse,
  ): void {
    em.persist(
      ProposalEvent.create({
        proposal,
        type: PROPOSAL_EVENT_TYPES.PORTAL_RESPONSE,
        payload: {
          decision: response.decision,
          reference: response.reference,
          preApprovedLimit: response.preApprovedLimit ?? null,
          note: response.note ?? null,
        },
      }),
    );
  }
}
