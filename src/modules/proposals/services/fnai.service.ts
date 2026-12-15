import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { ProposalStatus, ProposalStatusEnum } from '../../../value-objects/proposal-status.vo';
import {
  ASSET_TYPE_LABELS,
  type AssetType,
  CreditProposal,
} from '../entities/credit-proposal.entity';
import { PROPOSAL_EVENT_TYPES, ProposalEvent } from '../entities/proposal-event.entity';

export interface FnaiProposalResult {
  externalKey: string;
  status: string;
  result: 'approved' | 'rejected' | 'pending' | null;
  portalDecision: string | null;
  preApprovedLimit: string | null;
  requestedAmount: string;
  downPayment: string | null;
  assetType: string | null;
  assetTypeLabel: string | null;
  licensePlate: string | null;
  acceptedAt: string | null;
  decision?: {
    code: string;
    fullName: string;
    cpf: string;
    region: string | null;
    decidedAt: string;
  } | null;
  client: {
    name: string;
    documentNumber: string;
    personType: string;
    phone: string | null;
    email: string | null;
  };
  product: {
    code: string | null;
    name: string | null;
    supplierName: string | null;
  };
  timeline: Array<{ type: string; createdAt: string }>;
}

interface FnaiTimelineItem {
  type: string;
  createdAt: Date;
}

/**
 * Consulta pública do resultado final de uma solicitação para o controlador
 * FNAI.
 *
 * O sistema FNAI pergunta o desfecho de uma proposta usando a referência
 * externa gerada na pré-análise (`externalKey`, ex. `CT-...`). A resposta
 * consolida o estado atual da proposta, a pré-aprovação do portal, a decisão
 * do operador regional e o timeline de eventos — sem expor dados sensíveis de
 * auditoria interna (tokens de aceite, webhooks, etc.).
 */
@Injectable()
export class FnaiService {
  public constructor(
    @InjectRepository(CreditProposal)
    private readonly repo: EntityRepository<CreditProposal>,
    private readonly em: EntityManager,
  ) {}

  public async getProposalResult(externalKey: string): Promise<FnaiProposalResult | null> {
    const proposal: CreditProposal | null = await this.repo.findOne(
      { externalKey },
      { populate: ['client', 'product', 'product.supplier', 'supplier', 'operator'] },
    );

    if (!proposal) {
      return null;
    }

    const decisionEvent: ProposalEvent | null = await this.em.findOne(
      ProposalEvent,
      { proposal: proposal.id, type: PROPOSAL_EVENT_TYPES.OPERATOR_DECISION },
      { orderBy: { createdAt: 'DESC' } },
    );

    const events: FnaiTimelineItem[] = await this.em.find(
      ProposalEvent,
      { proposal: proposal.id },
      { orderBy: { createdAt: 'ASC' } },
    );

    const status: ProposalStatusEnum = ProposalStatus.create(proposal.status).value;

    let result: FnaiProposalResult['result'] = null;
    if (
      status === ProposalStatusEnum.APPROVED ||
      status === ProposalStatusEnum.CONTRACT_SENT ||
      status === ProposalStatusEnum.CREDIT_RELEASED
    ) {
      result = 'approved';
    } else if (status === ProposalStatusEnum.REJECTED) {
      result = 'rejected';
    } else if (
      status === ProposalStatusEnum.PENDING_INFO ||
      status === ProposalStatusEnum.AWAITING_OPERATOR
    ) {
      result = 'pending';
    }

    const assetType: AssetType | undefined = proposal.assetType as AssetType | undefined;

    return {
      externalKey: proposal.externalKey ?? externalKey,
      status: proposal.status,
      result,
      portalDecision: (proposal.portalResponse?.decision as string | undefined) ?? null,
      preApprovedLimit: proposal.preApprovedLimit ?? null,
      requestedAmount: proposal.requestedAmount,
      downPayment: proposal.downPayment ?? null,
      assetType: proposal.assetType ?? null,
      assetTypeLabel: assetType ? (ASSET_TYPE_LABELS[assetType] ?? assetType) : null,
      licensePlate: proposal.licensePlate ?? null,
      acceptedAt: proposal.acceptedAt?.toISOString() ?? null,
      decision: decisionEvent
        ? {
            code: proposal.operator?.code ?? '—',
            fullName: proposal.operator?.fullName ?? '—',
            cpf: proposal.operator?.cpf ?? '—',
            region: proposal.operator?.region ?? null,
            decidedAt: decisionEvent.createdAt.toISOString(),
          }
        : null,
      client: {
        name: proposal.client.name,
        documentNumber: proposal.client.documentNumber,
        personType: proposal.client.personType,
        phone: proposal.client.phone ?? null,
        email: proposal.client.email ?? null,
      },
      product: {
        code: proposal.product?.code ?? null,
        name: proposal.product?.name ?? null,
        supplierName: proposal.supplier?.name ?? proposal.product?.supplier?.name ?? null,
      },
      timeline: events.map((event) => ({
        type: event.type,
        createdAt: event.createdAt.toISOString(),
      })),
    };
  }
}
