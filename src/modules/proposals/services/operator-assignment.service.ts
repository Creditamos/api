import { LockMode } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ProposalStatus, ProposalStatusEnum } from '../../../value-objects/proposal-status.vo';
import { operator_new_proposal_message } from '../../bot-flow/messages/bot-messages';
import { toBrl } from '../../bot-flow/services/bot-flow.util';
import {
  OperatorRoutingService,
  type RoutingResult,
} from '../../operators/services/operator-routing.service';
import { WhatsappProvider } from '../../whatsapp/providers/whatsapp.provider';
import { CreditProposal } from '../entities/credit-proposal.entity';
import { PROPOSAL_EVENT_TYPES, ProposalEvent } from '../entities/proposal-event.entity';

export interface OperatorNotification {
  phone: string;
  text: string;
}

export interface ForwardResult {
  status: string;
  routing: RoutingResult;
  notify?: OperatorNotification;
}

/** Relações que o encaminhamento usa. */
export const FORWARD_POPULATE = ['client', 'product', 'product.supplier', 'supplier'] as const;

/**
 * F27: a proposta aceita vai direto para "aguardando operador", sem
 * pré-análise simulada (D12: a análise é manual). O operador sai da regra de
 * DDD do cliente (F07) e recebe o aviso no WhatsApp. O banco é o do produto
 * escolhido na indicação, até a ordem de bancos da F17.
 */
@Injectable()
export class OperatorAssignmentService implements OnApplicationBootstrap {
  private readonly logger: Logger = new Logger(OperatorAssignmentService.name);

  public constructor(
    private readonly em: EntityManager,
    private readonly routing: OperatorRoutingService,
    private readonly whatsappProvider: WhatsappProvider,
  ) {}

  /**
   * Move a proposta para AWAITING_OPERATOR e escolhe o operador, dentro da
   * transação de quem chama. Não envia nada: o aviso volta em `notify`, para
   * ser enviado depois do commit.
   */
  public async forward(em: EntityManager, proposal: CreditProposal): Promise<ForwardResult> {
    let current: ProposalStatus = ProposalStatus.create(proposal.status);
    if (current.isAwaitingAcceptance()) {
      current = current.transitionTo(ProposalStatusEnum.SUBMITTED);
    }
    const next: ProposalStatus = current.transitionTo(ProposalStatusEnum.AWAITING_OPERATOR);
    proposal.status = next.toString();
    proposal.updatedAt = new Date();

    const supplierId: string | undefined = proposal.supplier?.id ?? proposal.product?.supplier?.id;
    if (!proposal.supplier && proposal.product?.supplier) {
      proposal.supplier = proposal.product.supplier;
    }

    const routing: RoutingResult = supplierId
      ? await this.routing.pick(em, {
          supplierId,
          productId: proposal.product?.id ?? null,
          clientPhone: proposal.client.phone,
        })
      : { operator: null, reason: 'unassigned', areaCode: null, candidates: 0 };

    const operator = routing.operator;
    proposal.operator = operator ?? undefined;
    em.persist(
      ProposalEvent.create({
        proposal,
        type: PROPOSAL_EVENT_TYPES.OPERATOR_ASSIGNED,
        payload: {
          operatorId: operator?.id ?? null,
          operatorName: operator?.fullName ?? null,
          reason: routing.reason,
          areaCode: routing.areaCode,
          candidates: routing.candidates,
          openCounts: routing.openCounts ?? null,
        },
      }),
    );

    let notify: OperatorNotification | undefined;
    if (operator?.phone) {
      notify = {
        phone: operator.phone,
        text: operator_new_proposal_message({
          operatorName: operator.fullName,
          clientName: proposal.client.name,
          value: toBrl(proposal.requestedAmount),
          code: proposal.code,
          productName: proposal.product?.name ?? null,
        }),
      };
    }

    return { status: next.toString(), routing, notify };
  }

  /** Encaminha numa transação própria e avisa o operador depois do commit. */
  public async forwardById(proposalId: string): Promise<ForwardResult | null> {
    const holder: { result: ForwardResult | null } = { result: null };
    await this.em.fork().transactional(async (em) => {
      // Trava a linha: duas chamadas ao mesmo tempo não encaminham duas vezes.
      const locked: CreditProposal | null = await em.findOne(
        CreditProposal,
        { id: proposalId, status: ProposalStatusEnum.SUBMITTED },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      if (!locked) return;
      const proposal: CreditProposal = await em.populate(locked, [...FORWARD_POPULATE]);
      holder.result = await this.forward(em, proposal);
    });
    const done: ForwardResult | null = holder.result;
    if (done?.notify) await this.notify(done.notify);
    return done;
  }

  public async notify(notification: OperatorNotification): Promise<void> {
    try {
      await this.whatsappProvider.sendMessage(notification.phone, notification.text);
    } catch (error: unknown) {
      this.logger.warn(`Falha ao avisar o operador: ${(error as Error).message}`);
    }
  }

  /**
   * Propostas que ficaram em SUBMITTED (aceitas antes da F27, quando a
   * pré-análise estava desligada) seguem para o operador na subida da API.
   */
  public async onApplicationBootstrap(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const pending = await this.em
        .fork()
        .find(
          CreditProposal,
          { status: ProposalStatusEnum.SUBMITTED },
          { fields: ['id'], limit: 200, orderBy: { createdAt: 'ASC' } },
        );
      for (const proposal of pending) await this.forwardById(proposal.id);
      if (pending.length > 0) {
        this.logger.log(`${pending.length} proposta(s) em SUBMITTED encaminhada(s) ao operador`);
      }
    } catch (error: unknown) {
      this.logger.error('Falha ao encaminhar propostas pendentes', (error as Error).stack);
    }
  }
}
