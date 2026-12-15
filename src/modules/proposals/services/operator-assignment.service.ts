import { LockMode } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { ProposalStatusEnum } from '../../../value-objects/proposal-status.vo';
import {
  BANK_ROUTING_POPULATE,
  type BankDecisionInput,
  BankRoutingService,
  type BankStep,
  type OutgoingMessage,
} from '../../bank-routing/bank-routing.service';
import { WhatsappProvider } from '../../whatsapp/providers/whatsapp.provider';
import { CreditProposal } from '../entities/credit-proposal.entity';
import {
  BANK_REJECTION_REASONS,
  ProposalBankAttempt,
} from '../entities/proposal-bank-attempt.entity';
import type { StageInput } from '../stages/proposal-stages';

/** F17: status em que a proposta está com (ou esperando) um banco. */
export const BANK_ACTION_STATUSES: readonly string[] = [
  ProposalStatusEnum.AWAITING_OPERATOR,
  ProposalStatusEnum.PENDING_INFO,
  ProposalStatusEnum.REVIEW,
];

export interface BankAttemptResponse {
  id: string;
  supplierId: string;
  supplierName: string;
  productId: string;
  productName: string;
  operatorId: string | null;
  operatorName: string | null;
  sentAt: string;
  decidedAt: string | null;
  decision: string;
  reason: string | null;
  reasonLabel: string | null;
  note: string | null;
  manual: boolean;
  actor: string | null;
}

export type OperatorNotification = OutgoingMessage;

export interface ForwardResult {
  status: string;
  step: BankStep;
  /** Avisos para enviar depois do commit. */
  messages: OutgoingMessage[];
}

/** Relações que o encaminhamento usa. */
export const FORWARD_POPULATE = BANK_ROUTING_POPULATE;

/**
 * F27: a proposta aceita vai direto para "aguardando operador", sem
 * pré-análise simulada (D12: a análise é manual). F17: o banco é o da vez na
 * ordem da linha, e o operador desse banco sai da regra de DDD (F07).
 */
@Injectable()
export class OperatorAssignmentService implements OnApplicationBootstrap {
  private readonly logger: Logger = new Logger(OperatorAssignmentService.name);

  public constructor(
    private readonly em: EntityManager,
    private readonly banks: BankRoutingService,
    private readonly whatsappProvider: WhatsappProvider,
  ) {}

  /**
   * Envia a proposta ao primeiro banco, dentro da transação de quem chama. Não
   * envia mensagens: elas voltam em `messages`, para depois do commit.
   */
  public async forward(em: EntityManager, proposal: CreditProposal): Promise<ForwardResult> {
    const step: BankStep = await this.banks.start(em, proposal);
    return { status: proposal.status, step, messages: step.messages };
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
    for (const message of done?.messages ?? []) await this.notify(message);
    return done;
  }

  /** F17: decisão do banco registrada pelo painel. */
  public async bankDecision(
    proposalId: string,
    input: BankDecisionInput,
  ): Promise<BankStep['outcome']['kind']> {
    return this.bankAction(proposalId, (em, proposal) => this.banks.decide(em, proposal, input));
  }

  /** F17: "Enviar ao próximo banco" (o operador não respondeu). */
  public async nextBank(proposalId: string, actor: string): Promise<BankStep['outcome']['kind']> {
    return this.bankAction(proposalId, (em, proposal) =>
      this.banks.skipNoResponse(em, proposal, actor),
    );
  }

  /** F17: "Escolher banco", fora da ordem. */
  public async chooseBank(
    proposalId: string,
    productId: string,
    actor: string,
  ): Promise<BankStep['outcome']['kind']> {
    return this.bankAction(proposalId, (em, proposal) =>
      this.banks.choose(em, proposal, productId, actor),
    );
  }

  /**
   * F16: registra uma etapa da análise pelo painel e avisa o parceiro e o
   * cliente depois do commit. A mesma etapa de novo não reenvia.
   */
  public async advanceStage(
    proposalId: string,
    target: ProposalStatusEnum,
    input: StageInput = {},
  ): Promise<BankStep['outcome']['kind']> {
    return this.lockedAction(proposalId, null, (em, proposal) =>
      this.banks.advance(em, proposal, target, input),
    );
  }

  /** F17: fecha a tentativa em aberto quando a proposta é encerrada pelo status. */
  public async closePending(
    em: EntityManager,
    proposal: CreditProposal,
    decision: 'APPROVED' | 'CLOSED',
    actor?: string,
  ): Promise<void> {
    await this.banks.closePending(em, proposal, decision, actor);
  }

  /** F17: os bancos por onde a proposta passou, do primeiro ao atual. */
  public async bankAttempts(proposalId: string): Promise<BankAttemptResponse[]> {
    const attempts: ProposalBankAttempt[] = await this.em
      .fork()
      .find(
        ProposalBankAttempt,
        { proposal: proposalId },
        { populate: ['supplier', 'product', 'operator'], orderBy: { sentAt: 'ASC', id: 'ASC' } },
      );
    return attempts.map((attempt) => ({
      id: attempt.id,
      supplierId: attempt.supplier.id,
      supplierName: attempt.supplier.name,
      productId: attempt.product.id,
      productName: attempt.product.name,
      operatorId: attempt.operator?.id ?? null,
      operatorName: attempt.operator?.fullName ?? null,
      sentAt: attempt.sentAt.toISOString(),
      decidedAt: attempt.decidedAt?.toISOString() ?? null,
      decision: attempt.decision,
      reason: attempt.reason ?? null,
      reasonLabel: attempt.reason ? BANK_REJECTION_REASONS[attempt.reason] : null,
      note: attempt.reasonNote ?? null,
      manual: attempt.manual,
      actor: attempt.actor ?? null,
    }));
  }

  /** Trava a proposta, aplica a ação de banco e avisa depois do commit. */
  private async bankAction(
    proposalId: string,
    action: (em: EntityManager, proposal: CreditProposal) => Promise<BankStep>,
  ): Promise<BankStep['outcome']['kind']> {
    return this.lockedAction(proposalId, BANK_ACTION_STATUSES, action);
  }

  private async lockedAction(
    proposalId: string,
    allowed: readonly string[] | null,
    action: (em: EntityManager, proposal: CreditProposal) => Promise<BankStep>,
  ): Promise<BankStep['outcome']['kind']> {
    const holder: { step: BankStep | null } = { step: null };
    await this.em.fork().transactional(async (em) => {
      const locked: CreditProposal | null = await em.findOne(
        CreditProposal,
        { id: proposalId },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      if (!locked) throw new NotFoundException('Proposal not found');
      if (allowed && !allowed.includes(locked.status)) {
        throw new BadRequestException('A proposta não está em análise com um banco');
      }
      const proposal: CreditProposal = await em.populate(locked, [...FORWARD_POPULATE]);
      holder.step = await action(em, proposal);
    });
    const step: BankStep | null = holder.step;
    if (!step) throw new BadRequestException('Nada foi feito');
    await this.notifyAll(step.messages);
    return step.outcome.kind;
  }

  public async notify(notification: OutgoingMessage): Promise<void> {
    try {
      await this.whatsappProvider.sendMessage(notification.phone, notification.text);
    } catch (error: unknown) {
      this.logger.warn(`Falha ao enviar aviso: ${(error as Error).message}`);
    }
  }

  public async notifyAll(messages: OutgoingMessage[]): Promise<void> {
    for (const message of messages) await this.notify(message);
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
