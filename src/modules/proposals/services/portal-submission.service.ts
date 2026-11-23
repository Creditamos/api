import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Money } from '../../../value-objects/money.vo';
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
import { Product } from '../../products/entities/product.entity';
import { Supplier } from '../../suppliers/supplier.entity';
import { type AssetType, CreditProposal } from '../entities/credit-proposal.entity';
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
      extraNotifications?: SubmissionNotification[];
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

        const creditamosDispatch = await this.dispatchToCreditamosBank(proposal, em);

        return {
          submitted: true,
          decision: response.decision,
          status: next.toString(),
          reference: response.reference,
          ...(notify ? { notify } : {}),
          ...(creditamosDispatch?.notify
            ? { extraNotifications: [creditamosDispatch.notify] }
            : {}),
        };
      }
      case 'PENDING': {
        const next: ProposalStatus = current.transitionTo(ProposalStatusEnum.PENDING_INFO);
        proposal.status = next.toString();
        this.persistResponseEvent(em, proposal, response);
        const creditamosDispatch = await this.dispatchToCreditamosBank(proposal, em);
        return {
          submitted: true,
          decision: response.decision,
          status: next.toString(),
          reference: response.reference,
          ...(creditamosDispatch?.notify
            ? { extraNotifications: [creditamosDispatch.notify] }
            : {}),
        };
      }
      case 'DENIED': {
        const next: ProposalStatus = current.transitionTo(ProposalStatusEnum.REJECTED);
        proposal.status = next.toString();
        this.persistResponseEvent(em, proposal, response);
        const creditamosDispatch = await this.dispatchToCreditamosBank(proposal, em);
        return {
          submitted: true,
          decision: response.decision,
          status: next.toString(),
          reference: response.reference,
          ...(creditamosDispatch?.notify
            ? { extraNotifications: [creditamosDispatch.notify] }
            : {}),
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
          if (result.extraNotifications) {
            notifications.push(...result.extraNotifications);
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

  private async dispatchToCreditamosBank(
    proposal: CreditProposal,
    em: EntityManager,
  ): Promise<{ creditamosProposal: CreditProposal; notify?: SubmissionNotification } | null> {
    if (!em || typeof em.findOne !== 'function') {
      return null;
    }

    const creditamosSupplier = await em.findOne(Supplier, { code: '001', isActive: true });
    if (!creditamosSupplier) {
      return null;
    }

    const supplierId = proposal.supplier?.id ?? proposal.product?.supplier?.id;
    if (supplierId === creditamosSupplier.id) {
      return null;
    }

    const externalKey = proposal.externalKey
      ? `${proposal.externalKey}-BC`
      : `BC-${proposal.id.slice(0, 8)}`;

    const alreadyDispatched = await em.findOne(CreditProposal, {
      $or: [
        { externalKey },
        {
          client: proposal.client,
          supplier: creditamosSupplier,
          requestedAmount: proposal.requestedAmount,
        },
      ],
    });

    if (alreadyDispatched) {
      return null;
    }

    let creditamosProduct: Product | undefined;
    if (proposal.product) {
      creditamosProduct =
        (await em.findOne(Product, {
          supplier: creditamosSupplier,
          code: proposal.product.code,
          isActive: true,
        })) ?? undefined;
    }

    const candidates: Operator[] =
      typeof em.find === 'function'
        ? ((await em.find(
            Operator,
            { supplier: creditamosSupplier.id, isActive: true },
            { orderBy: { code: 'ASC' } },
          )) ?? [])
        : [];

    let assignedOperator: Operator | undefined;
    if (candidates.length > 0) {
      const clientPhone = proposal.client.phone ?? proposal.responsiblePhone ?? '';
      const isInterior =
        clientPhone.includes('19') || clientPhone.includes('16') || clientPhone.includes('17');
      if (isInterior) {
        assignedOperator = candidates.find((c) => c.region?.includes('Interior')) ?? candidates[0];
      } else {
        assignedOperator = candidates.find((c) => c.region?.includes('Capital')) ?? candidates[0];
      }
    }

    const creditamosProposal = CreditProposal.create({
      client: proposal.client,
      partner: proposal.partner,
      product: creditamosProduct,
      supplier: creditamosSupplier,
      operator: assignedOperator,
      requestedAmount: Money.create(proposal.requestedAmount),
      downPayment: proposal.downPayment ? Money.create(proposal.downPayment) : undefined,
      preApprovedLimit: proposal.preApprovedLimit
        ? Money.create(proposal.preApprovedLimit)
        : undefined,
      status: proposal.status,
      externalKey,
      assetType: proposal.assetType as AssetType | undefined,
      licensePlate: proposal.licensePlate,
      responsibleName: proposal.responsibleName,
      responsibleCpf: proposal.responsibleCpf,
      responsiblePhone: proposal.responsiblePhone,
      responsibleEmail: proposal.responsibleEmail,
      acceptedAt: proposal.acceptedAt,
      partnerAcceptedAt: proposal.partnerAcceptedAt,
      portalResponse: proposal.portalResponse,
    });

    em.persist(creditamosProposal);

    em.persist(
      ProposalEvent.create({
        proposal: creditamosProposal,
        type: PROPOSAL_EVENT_TYPES.SUBMITTED_TO_PORTAL,
        payload: {
          reference: externalKey,
          dispatchedFromProposalId: proposal.id,
          supplier: 'Banco Creditamos',
          submittedAt: new Date().toISOString(),
        },
      }),
    );

    let notify: SubmissionNotification | undefined;

    if (assignedOperator) {
      em.persist(
        ProposalEvent.create({
          proposal: creditamosProposal,
          type: PROPOSAL_EVENT_TYPES.OPERATOR_ASSIGNED,
          payload: {
            operatorId: assignedOperator.id,
            operatorCpf: assignedOperator.cpf,
            operatorName: assignedOperator.fullName,
            region: assignedOperator.region ?? null,
          },
        }),
      );

      if (assignedOperator.phone) {
        notify = {
          phone: assignedOperator.phone,
          text: operator_new_proposal_message(
            assignedOperator.fullName,
            creditamosProposal.client.name,
            toBrl(creditamosProposal.requestedAmount),
          ),
        };
      }
    }

    return { creditamosProposal, notify };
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
