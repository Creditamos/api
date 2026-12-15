import type { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException, Injectable } from '@nestjs/common';
import { ProposalStatus, ProposalStatusEnum } from '../../value-objects/proposal-status.vo';
import { Operator } from '../operators/entities/operator.entity';
import {
  OperatorRoutingService,
  type RoutingResult,
} from '../operators/services/operator-routing.service';
import { Product } from '../products/entities/product.entity';
import type { ProductSubclass } from '../products/entities/product-subclass.entity';
import type { CreditProposal } from '../proposals/entities/credit-proposal.entity';
import {
  BANK_REJECTION_REASONS,
  type BankRejectionReason,
  ProposalBankAttempt,
} from '../proposals/entities/proposal-bank-attempt.entity';
import { PROPOSAL_EVENT_TYPES, ProposalEvent } from '../proposals/entities/proposal-event.entity';
import {
  issueOperatorTerm,
  revokePendingOperatorTerms,
} from '../proposals/operator-terms/operator-terms';
import { changeStage, type StageInput } from '../proposals/stages/proposal-stages';

export interface OutgoingMessage {
  phone: string;
  text: string;
}

/** O que aconteceu com a proposta depois de uma ação de banco. */
export type BankOutcome =
  | { kind: 'sent'; attempt: ProposalBankAttempt; routing: RoutingResult }
  /** Nenhum banco da ordem disponível: a proposta fica sem banco, em destaque. */
  | { kind: 'no-bank' }
  | { kind: 'approved' }
  /** F16: outra etapa registrada (em análise, documentos, contrato, crédito, cancelada). */
  | { kind: 'stage'; status: string }
  /** O último banco da ordem recusou: a proposta foi recusada de vez. */
  | { kind: 'rejected'; reason: BankRejectionReason };

export interface BankStep {
  outcome: BankOutcome;
  /** Avisos para enviar depois do commit (operador, cliente, parceiro). */
  messages: OutgoingMessage[];
}

/** Relações que as ações de banco leem da proposta. */
export const BANK_ROUTING_POPULATE = [
  'client',
  'client.masterAgent',
  'partner',
  'product',
  'product.supplier',
  'productSubclass',
  'supplier',
  'operator',
] as const;

export interface BankDecisionInput {
  decision: 'approve' | 'reject';
  reason?: BankRejectionReason;
  note?: string;
  /** Quem decidiu: operador (bot) ou usuário do painel. */
  actor?: string;
  operatorId?: string;
  /** F16: valor aprovado pelo banco. */
  approvedAmount?: string | number;
}

/**
 * F17 (D09): a proposta aceita vai para um banco por vez, na ordem de
 * preferência da linha de produto. Se o banco recusa, vai para o próximo; só
 * quando nenhum banco sobra é que a proposta é recusada de vez. O operador de
 * cada banco sai da regra de DDD (F07).
 */
@Injectable()
export class BankRoutingService {
  public constructor(private readonly routing: OperatorRoutingService) {}

  /**
   * Depois do aceite do cliente. Proposta criada no painel com um produto
   * escolhido começa por esse banco; a do bot começa pelo primeiro da ordem.
   */
  public async start(em: EntityManager, proposal: CreditProposal): Promise<BankStep> {
    const attempts: number = await em.count(ProposalBankAttempt, { proposal: proposal.id });
    if (attempts === 0 && proposal.product) {
      const product: Product = await em.findOneOrFail(
        Product,
        { id: proposal.product.id },
        { populate: ['supplier'] },
      );
      return this.sendTo(em, proposal, product, { position: 'chosen' });
    }
    return this.sendToNext(em, proposal, { afterRejection: false });
  }

  /** Decisão do operador do banco da vez (bot ou painel). */
  public async decide(
    em: EntityManager,
    proposal: CreditProposal,
    input: BankDecisionInput,
  ): Promise<BankStep> {
    const pending: ProposalBankAttempt | null = await this.pendingAttempt(em, proposal);

    if (input.decision === 'approve') {
      pending?.close('APPROVED', { actor: input.actor });
      this.event(em, proposal, PROPOSAL_EVENT_TYPES.BANK_DECISION, {
        attemptId: pending?.id ?? null,
        supplierName: pending?.supplier.name ?? proposal.supplier?.name ?? null,
        decision: 'APPROVED',
        actor: input.actor ?? null,
        operatorId: input.operatorId ?? null,
      });
      const messages = changeStage(em, proposal, ProposalStatusEnum.APPROVED, {
        approvedAmount: input.approvedAmount,
        actor: input.actor,
        operatorId: input.operatorId,
      });
      return { outcome: { kind: 'approved' }, messages };
    }

    const reason: BankRejectionReason = input.reason ?? 'OTHER';
    if (!(reason in BANK_REJECTION_REASONS)) {
      throw new BadRequestException('Motivo de recusa inválido');
    }
    pending?.close('REJECTED', { reason, note: input.note, actor: input.actor });
    this.event(em, proposal, PROPOSAL_EVENT_TYPES.BANK_DECISION, {
      attemptId: pending?.id ?? null,
      supplierName: pending?.supplier.name ?? proposal.supplier?.name ?? null,
      decision: 'REJECTED',
      reason,
      reasonLabel: BANK_REJECTION_REASONS[reason],
      note: input.note?.trim() || null,
      actor: input.actor ?? null,
      operatorId: input.operatorId ?? null,
    });
    return this.sendToNext(em, proposal, { afterRejection: true, lastReason: reason });
  }

  /** "Enviar ao próximo banco": o operador não respondeu. */
  public async skipNoResponse(
    em: EntityManager,
    proposal: CreditProposal,
    actor: string,
  ): Promise<BankStep> {
    const pending: ProposalBankAttempt | null = await this.pendingAttempt(em, proposal);
    if (!pending) throw new BadRequestException('A proposta não está com nenhum banco agora');
    pending.close('NO_RESPONSE', { actor });
    this.event(em, proposal, PROPOSAL_EVENT_TYPES.BANK_DECISION, {
      attemptId: pending.id,
      supplierName: pending.supplier.name,
      decision: 'NO_RESPONSE',
      actor,
    });
    return this.sendToNext(em, proposal, { afterRejection: false });
  }

  /** "Escolher banco": manda para um produto específico, fora da ordem. */
  public async choose(
    em: EntityManager,
    proposal: CreditProposal,
    productId: string,
    actor: string,
  ): Promise<BankStep> {
    const product: Product | null = await em.findOne(
      Product,
      { id: productId, isActive: true, supplier: { isActive: true } },
      { populate: ['supplier'] },
    );
    if (!product) throw new BadRequestException('Produto inexistente ou inativo');
    const pending: ProposalBankAttempt | null = await this.pendingAttempt(em, proposal);
    if (pending?.product.id === product.id) {
      throw new BadRequestException('A proposta já está com este banco');
    }
    if (pending) {
      pending.close('REPLACED', { actor });
      this.event(em, proposal, PROPOSAL_EVENT_TYPES.BANK_DECISION, {
        attemptId: pending.id,
        supplierName: pending.supplier.name,
        decision: 'REPLACED',
        actor,
      });
    }
    return this.sendTo(em, proposal, product, { position: 'manual', actor });
  }

  /**
   * F16: registra uma etapa da análise (bot do operador ou painel). Aprovar
   * fecha a tentativa com o banco como aprovada; recusar ou cancelar por aqui
   * encerra a proposta e a tentativa. A recusa que passa ao próximo banco é a
   * `decide`.
   */
  public async advance(
    em: EntityManager,
    proposal: CreditProposal,
    target: ProposalStatusEnum,
    input: StageInput = {},
  ): Promise<BankStep> {
    if (proposal.status === target) {
      return { outcome: { kind: 'stage', status: target }, messages: [] };
    }
    if (target === ProposalStatusEnum.APPROVED) {
      return this.decide(em, proposal, { decision: 'approve', ...input });
    }
    if (target === ProposalStatusEnum.REJECTED || target === ProposalStatusEnum.CANCELLED) {
      await this.closePending(em, proposal, 'CLOSED', input.actor);
    }
    const messages = changeStage(em, proposal, target, input);
    return { outcome: { kind: 'stage', status: target }, messages };
  }

  /** Fecha a tentativa em aberto quando a proposta é encerrada de outro jeito. */
  public async closePending(
    em: EntityManager,
    proposal: CreditProposal,
    decision: 'APPROVED' | 'CLOSED',
    actor?: string,
  ): Promise<void> {
    const pending: ProposalBankAttempt | null = await this.pendingAttempt(em, proposal);
    pending?.close(decision, { actor });
  }

  public async pendingAttempt(
    em: EntityManager,
    proposal: CreditProposal,
  ): Promise<ProposalBankAttempt | null> {
    return em.findOne(
      ProposalBankAttempt,
      { proposal: proposal.id, decision: 'PENDING' },
      { populate: ['supplier', 'product'] },
    );
  }

  /** Próximo banco da ordem da linha, pulando os que não servem. */
  public async nextProduct(em: EntityManager, proposal: CreditProposal): Promise<Product | null> {
    const line: ProductSubclass | undefined =
      proposal.productSubclass ?? proposal.product?.subclass ?? undefined;
    if (!line) return null;

    const tried: ProposalBankAttempt[] = await em.find(ProposalBankAttempt, {
      proposal: proposal.id,
    });
    const triedSuppliers: Set<string> = new Set(tried.map((attempt) => attempt.supplier.id));

    const products: Product[] = await em.find(
      Product,
      {
        subclass: line.id,
        isActive: true,
        supplier: { isActive: true },
        linePriority: { $ne: null },
      },
      { populate: ['supplier'], orderBy: { linePriority: 'ASC' } },
    );

    for (const product of products) {
      if (triedSuppliers.has(product.supplier.id)) continue;
      if (!product.clientTypes.includes(proposal.client.personType as never)) continue;
      const served: boolean = await this.routing.canServe(em, {
        supplierId: product.supplier.id,
        productId: product.id,
        clientPhone: proposal.client.phone,
      });
      if (!served) continue;
      return product;
    }
    return null;
  }

  private async sendToNext(
    em: EntityManager,
    proposal: CreditProposal,
    options: { afterRejection: boolean; lastReason?: BankRejectionReason },
  ): Promise<BankStep> {
    const product: Product | null = await this.nextProduct(em, proposal);
    if (product) return this.sendTo(em, proposal, product, { position: 'order' });

    if (options.afterRejection) {
      // O último banco recusou: a proposta é recusada de vez.
      const reason: BankRejectionReason = options.lastReason ?? 'OTHER';
      this.event(em, proposal, PROPOSAL_EVENT_TYPES.NO_BANK_AVAILABLE, {
        final: true,
        reason,
        reasonLabel: BANK_REJECTION_REASONS[reason],
      });
      // F16: "não aprovada", sem o motivo nos avisos.
      const messages = changeStage(em, proposal, ProposalStatusEnum.REJECTED, {});
      return { outcome: { kind: 'rejected', reason }, messages };
    }

    // Nenhum banco disponível: fica sem banco, em destaque para o gestor.
    this.setStatus(proposal, ProposalStatusEnum.AWAITING_OPERATOR);
    proposal.supplier = undefined;
    proposal.operator = undefined;
    await revokePendingOperatorTerms(em, proposal.id);
    this.event(em, proposal, PROPOSAL_EVENT_TYPES.NO_BANK_AVAILABLE, {
      final: false,
      line: proposal.productSubclass?.name ?? null,
    });
    return { outcome: { kind: 'no-bank' }, messages: [] };
  }

  private async sendTo(
    em: EntityManager,
    proposal: CreditProposal,
    product: Product,
    options: { position: 'order' | 'chosen' | 'manual'; actor?: string },
  ): Promise<BankStep> {
    this.setStatus(proposal, ProposalStatusEnum.AWAITING_OPERATOR);
    proposal.supplier = product.supplier;
    proposal.product = product;
    if (!proposal.productSubclass && product.subclass) proposal.productSubclass = product.subclass;

    const routing: RoutingResult = await this.routing.pick(em, {
      supplierId: product.supplier.id,
      productId: product.id,
      clientPhone: proposal.client.phone,
    });
    const operator: Operator | null = routing.operator;
    proposal.operator = operator ?? undefined;

    // Grava antes o fechamento da tentativa anterior: o banco só aceita uma
    // tentativa em aberto por proposta, e o flush insere antes de atualizar.
    await em.flush();
    const attempt: ProposalBankAttempt = ProposalBankAttempt.create({
      proposal,
      supplier: product.supplier,
      product,
      operator: operator ?? undefined,
      manual: options.position === 'manual',
      actor: options.actor,
    });
    em.persist(attempt);

    this.event(em, proposal, PROPOSAL_EVENT_TYPES.BANK_SENT, {
      attemptId: attempt.id,
      supplierId: product.supplier.id,
      supplierName: product.supplier.name,
      productId: product.id,
      productName: product.name,
      position: options.position,
      linePriority: product.linePriority ?? null,
      actor: options.actor ?? null,
    });
    this.event(em, proposal, PROPOSAL_EVENT_TYPES.OPERATOR_ASSIGNED, {
      operatorId: operator?.id ?? null,
      operatorName: operator?.fullName ?? null,
      reason: routing.reason,
      areaCode: routing.areaCode,
      candidates: routing.candidates,
      openCounts: routing.openCounts ?? null,
    });

    // F21: o operador recebe só o resumo e o link do termo; os dados do cliente
    // chegam depois que ele confirma. Links de outros operadores deixam de valer.
    const messages: OutgoingMessage[] = [];
    if (operator) {
      const issue = await issueOperatorTerm(em, proposal, operator, { revokeOthers: true });
      if (issue.message) messages.push(issue.message);
    } else {
      await revokePendingOperatorTerms(em, proposal.id);
    }
    return { outcome: { kind: 'sent', attempt, routing }, messages };
  }

  private setStatus(proposal: CreditProposal, target: ProposalStatusEnum): void {
    let current: ProposalStatus = ProposalStatus.create(proposal.status);
    if (current.value === target) return;
    if (current.isAwaitingAcceptance())
      current = current.transitionTo(ProposalStatusEnum.SUBMITTED);
    proposal.status = current.transitionTo(target).toString();
    proposal.updatedAt = new Date();
  }

  private event(
    em: EntityManager,
    proposal: CreditProposal,
    type: string,
    payload: Record<string, unknown>,
  ): void {
    em.persist(ProposalEvent.create({ proposal, type, payload }));
  }
}
