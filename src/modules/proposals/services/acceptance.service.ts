import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { ProposalStatus, ProposalStatusEnum } from '../../../value-objects/proposal-status.vo';
import type { ClientPersonType } from '../../clients/entities/client-class.entity';
import { WhatsappProvider } from '../../whatsapp/providers/whatsapp.provider';
import {
  ASSET_TYPE_LABELS,
  type AssetType,
  CreditProposal,
} from '../entities/credit-proposal.entity';
import { PROPOSAL_EVENT_TYPES, ProposalEvent } from '../entities/proposal-event.entity';
import { PortalSubmissionService, type SubmissionNotification } from './portal-submission.service';

export interface AcceptanceSummary {
  token: string;
  status: string;
  clientName: string;
  personType: string;
  productName: string | null;
  supplierName: string | null;
  requestedAmount: string;
  downPayment: string | null;
  assetType: string | null;
  assetTypeLabel: string | null;
  licensePlate: string | null;
}

export type AcceptanceDecisionOutcome =
  | 'accepted'
  | 'rejected'
  | 'already-accepted'
  | 'already-rejected'
  | 'invalid-state';

@Injectable()
export class AcceptanceService {
  public constructor(
    @InjectRepository(CreditProposal)
    private readonly repo: EntityRepository<CreditProposal>,
    private readonly em: EntityManager,
    private readonly portalSubmission: PortalSubmissionService,
    private readonly whatsappProvider: WhatsappProvider,
  ) {}

  public async getByToken(token: string): Promise<AcceptanceSummary | null> {
    const proposal: CreditProposal | null = await this.repo.findOne(
      { acceptanceToken: token },
      { populate: ['client', 'product', 'product.supplier', 'supplier'] },
    );

    if (!proposal) {
      return null;
    }

    return this.toSummary(proposal);
  }

  public async decide(
    token: string,
    decision: 'approve' | 'reject',
  ): Promise<{ token: string; outcome: AcceptanceDecisionOutcome; status: string }> {
    let outcome: AcceptanceDecisionOutcome = 'invalid-state';
    let status: string = '';
    let notify: SubmissionNotification | undefined;
    const extraNotifications: SubmissionNotification[] = [];

    await this.em.transactional(async (em) => {
      const proposal: CreditProposal | null = await em.findOne(
        CreditProposal,
        { acceptanceToken: token },
        { populate: ['client', 'product', 'product.supplier', 'supplier'] },
      );

      if (!proposal) {
        outcome = 'invalid-state';
        status = '';
        return;
      }

      const current: ProposalStatus = ProposalStatus.create(proposal.status);

      if (current.value === ProposalStatusEnum.REJECTED) {
        outcome = 'already-rejected';
        status = current.toString();
        return;
      }

      if (!current.isAwaitingAcceptance()) {
        outcome = current.isTerminal() ? 'already-rejected' : 'already-accepted';
        status = current.toString();
        return;
      }

      if (decision === 'approve') {
        const next: ProposalStatus = current.transitionTo(ProposalStatusEnum.SUBMITTED);
        proposal.status = next.toString();
        proposal.acceptedAt = new Date();
        proposal.updatedAt = new Date();
        em.persist(
          ProposalEvent.create({
            proposal,
            type: PROPOSAL_EVENT_TYPES.CLIENT_ACCEPTED,
            payload: { decision, acceptedAt: proposal.acceptedAt.toISOString() },
          }),
        );

        const submitted = await this.portalSubmission.submitForPreAnalysis(proposal, em);
        outcome = 'accepted';
        status = submitted.submitted ? submitted.status : next.toString();
        notify = submitted.submitted ? submitted.notify : undefined;
        if (submitted.submitted && submitted.extraNotifications) {
          extraNotifications.push(...submitted.extraNotifications);
        }
      } else {
        const next: ProposalStatus = current.transitionTo(ProposalStatusEnum.REJECTED);
        proposal.status = next.toString();
        proposal.updatedAt = new Date();
        em.persist(
          ProposalEvent.create({
            proposal,
            type: PROPOSAL_EVENT_TYPES.CLIENT_DECLINED,
            payload: { decision },
          }),
        );
        outcome = 'rejected';
        status = next.toString();
      }
    });

    if (notify) {
      await this.whatsappProvider.sendMessage(notify.phone, notify.text);
    }
    for (const extra of extraNotifications) {
      await this.whatsappProvider.sendMessage(extra.phone, extra.text);
    }

    return { token, outcome, status };
  }

  private toSummary(proposal: CreditProposal): AcceptanceSummary {
    const assetType: AssetType | undefined = proposal.assetType as AssetType | undefined;

    return {
      token: proposal.acceptanceToken ?? '',
      status: proposal.status,
      clientName: proposal.client.name,
      personType: proposal.client.personType as ClientPersonType,
      productName: proposal.product?.name ?? null,
      supplierName: proposal.supplier?.name ?? proposal.product?.supplier?.name ?? null,
      requestedAmount: proposal.getRequestedAmount().toString(),
      downPayment: proposal.getDownPayment()?.toString() ?? null,
      assetType: proposal.assetType ?? null,
      assetTypeLabel: assetType ? ASSET_TYPE_LABELS[assetType] : null,
      licensePlate: proposal.licensePlate ?? null,
    };
  }
}
