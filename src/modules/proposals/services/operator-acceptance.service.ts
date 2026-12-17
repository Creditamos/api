import { LockMode } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { runAfterResponse } from '../../../common/utils/after-response';
import { ProposalStatusEnum } from '../../../value-objects/proposal-status.vo';
import { BankRoutingService, type OutgoingMessage } from '../../bank-routing/bank-routing.service';
import { proposal_code_label } from '../../bot-flow/messages/bot-messages';
import { BotFlowService } from '../../bot-flow/services/bot-flow.service';
import { StorageService } from '../../storage/storage.service';
import { CreditProposal } from '../entities/credit-proposal.entity';
import { OperatorTermAcceptance } from '../entities/operator-term-acceptance.entity';
import { ProposalBankAttempt } from '../entities/proposal-bank-attempt.entity';
import { PROPOSAL_EVENT_TYPES, ProposalEvent } from '../entities/proposal-event.entity';
import {
  OPERATOR_TERM_OPEN_STATUSES,
  proposalValueLabel,
  revokePendingOperatorTerms,
} from '../operator-terms/operator-terms';
import {
  type AcceptanceRequestInfo,
  type AcceptanceSignatureInput,
  decodeSignatureDataUrl,
  maskAcceptanceDocument,
  SIGNATURE_REQUIRED_MESSAGE,
} from './acceptance.service';
import { OperatorAssignmentService } from './operator-assignment.service';

export interface OperatorAcceptanceSummary {
  token: string;
  /**
   * `EXPIRED`: o link venceu; `REVOKED`: a proposta passou para outro operador
   * ou foi encerrada antes da confirmação.
   */
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'REVOKED';
  operatorName: string;
  /** CPF com o começo e o fim escondidos. */
  operatorDocument: string;
  /** Resumo da proposta, sem dados do cliente. */
  proposalCode: string;
  productName: string | null;
  value: string;
  hasSavedSignature: boolean;
  /** F41: a proposta foi encerrada (cancelada, recusada ou concluída), não trocada de operador. */
  closed: boolean;
}

export type OperatorDecisionOutcome =
  | 'accepted'
  | 'rejected'
  | 'already-accepted'
  | 'already-rejected'
  | 'expired'
  | 'unavailable'
  | 'invalid-state';

/**
 * F21 (D13): página do termo do operador, uma por proposta que ele assume.
 * O link é público (o token protege), como o do cliente e o do parceiro.
 * Confirmado o termo, a proposta passa para "Em análise" (avisos da F16) e o
 * bot manda ao operador os dados do cliente e o menu da proposta.
 */
@Injectable()
export class OperatorAcceptanceService {
  private readonly logger: Logger = new Logger(OperatorAcceptanceService.name);

  public constructor(
    private readonly em: EntityManager,
    private readonly storage: StorageService,
    private readonly banks: BankRoutingService,
    private readonly assignment: OperatorAssignmentService,
    private readonly botFlow: BotFlowService,
  ) {}

  public async getByToken(token: string): Promise<OperatorAcceptanceSummary | null> {
    const acceptance: OperatorTermAcceptance | null = await this.em
      .fork()
      .findOne(
        OperatorTermAcceptance,
        { token },
        { populate: ['operator', 'proposal', 'proposal.product', 'proposal.productSubclass'] },
      );
    if (!acceptance) return null;
    const proposal: CreditProposal = acceptance.proposal;

    return {
      token: acceptance.token,
      status: this.publicStatus(acceptance),
      operatorName: acceptance.operator.fullName,
      operatorDocument: maskAcceptanceDocument(acceptance.operator.cpf),
      proposalCode: proposal_code_label(proposal.code),
      productName: proposal.productSubclass?.name ?? proposal.product?.name ?? null,
      value: proposalValueLabel(proposal),
      hasSavedSignature: Boolean(acceptance.operator.signatureKey),
      closed: !OPERATOR_TERM_OPEN_STATUSES.includes(proposal.status),
    };
  }

  /** Assinatura salva do operador, só enquanto o termo aguarda a decisão. */
  public async getSavedSignature(token: string): Promise<Uint8Array | null> {
    const acceptance: OperatorTermAcceptance | null = await this.em
      .fork()
      .findOne(OperatorTermAcceptance, { token }, { populate: ['operator', 'proposal'] });
    const key: string | undefined = acceptance?.operator.signatureKey;
    if (!acceptance || !key || this.publicStatus(acceptance) !== 'PENDING') return null;
    return this.storage.readSignature(key);
  }

  public async decide(
    token: string,
    decision: 'approve' | 'reject',
    signatureInput: AcceptanceSignatureInput = {},
    request: AcceptanceRequestInfo = {},
  ): Promise<{ token: string; outcome: OperatorDecisionOutcome }> {
    let outcome: OperatorDecisionOutcome = 'invalid-state';
    let decidedId: string | undefined;
    let messages: OutgoingMessage[] = [];

    await this.em.fork().transactional(async (em) => {
      const found = await em.findOne(
        OperatorTermAcceptance,
        { token },
        { fields: ['id', 'proposal'] },
      );
      if (!found) return;

      // Trava a proposta e depois o aceite, na mesma ordem da troca de banco:
      // a troca de operador e o aceite não correm juntos.
      const locked: CreditProposal | null = await em.findOne(
        CreditProposal,
        { id: found.proposal.id },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );
      if (!locked) return;
      const acceptance: OperatorTermAcceptance = await em.findOneOrFail(
        OperatorTermAcceptance,
        { id: found.id },
        { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
      );
      await em.populate(acceptance, ['operator']);

      if (acceptance.status === 'ACCEPTED') {
        outcome = 'already-accepted';
        return;
      }
      if (acceptance.status === 'DECLINED') {
        outcome = 'already-rejected';
        return;
      }
      if (acceptance.status === 'REVOKED') {
        outcome = 'unavailable';
        return;
      }
      if (acceptance.isExpired()) {
        outcome = 'expired';
        return;
      }
      const operatorId: string = acceptance.operator.id;
      const current: string | undefined = locked.operator?.id;
      if (
        !OPERATOR_TERM_OPEN_STATUSES.includes(locked.status) ||
        (current && current !== operatorId)
      ) {
        acceptance.status = 'REVOKED';
        acceptance.decidedAt = new Date();
        outcome = 'unavailable';
        return;
      }

      acceptance.decidedAt = new Date();
      acceptance.ip = request.ip?.slice(0, 64);
      acceptance.userAgent = request.userAgent?.slice(0, 300);
      const proposal: CreditProposal = await em.populate(locked, [
        'client',
        'client.masterAgent',
        'partner',
        'product',
        'product.supplier',
        'productSubclass',
        'supplier',
        'operator',
      ]);

      if (decision === 'reject') {
        acceptance.status = 'DECLINED';
        em.persist(
          ProposalEvent.create({
            proposal,
            type: PROPOSAL_EVENT_TYPES.OPERATOR_TERM_DECLINED,
            payload: {
              acceptanceId: acceptance.id,
              operatorId,
              operatorName: acceptance.operator.fullName,
            },
          }),
        );
        outcome = 'rejected';
        decidedId = acceptance.id;
        return;
      }

      await this.applySignature(acceptance, signatureInput);
      acceptance.status = 'ACCEPTED';
      acceptance.termVersion = signatureInput.termVersion?.slice(0, 40);
      outcome = 'accepted';
      decidedId = acceptance.id;

      // Proposta sem operador (escolhida pelo menu do bot): fica com quem assinou.
      if (!current) {
        proposal.operator = acceptance.operator;
        const pending: ProposalBankAttempt | null = await this.banks.pendingAttempt(em, proposal);
        if (pending && !pending.operator) pending.operator = acceptance.operator;
        await revokePendingOperatorTerms(em, proposal.id, operatorId);
      }

      em.persist(
        ProposalEvent.create({
          proposal,
          type: PROPOSAL_EVENT_TYPES.OPERATOR_TERM_ACCEPTED,
          payload: {
            acceptanceId: acceptance.id,
            operatorId,
            operatorName: acceptance.operator.fullName,
            signatureSource: acceptance.signatureSource ?? null,
            termVersion: acceptance.termVersion ?? null,
          },
        }),
      );

      // Etapa 3 da F16: "Em análise", com o aviso ao parceiro e ao cliente.
      if (proposal.status === ProposalStatusEnum.AWAITING_OPERATOR) {
        const step = await this.banks.advance(em, proposal, ProposalStatusEnum.REVIEW, {
          actor: `operador:${operatorId}`,
          operatorId,
        });
        messages = step.messages;
      }
    });

    if (decidedId) {
      const id: string = decidedId;
      // F41: depois de responder à página, os avisos e os dados ao operador pelo
      // bot. Uma falha aqui não desfaz o aceite; o operador vê os dados no menu.
      runAfterResponse(
        this.logger,
        `Falha ao avisar o operador depois do termo ${id}`,
        async () => {
          await this.assignment.notifyAll(messages);
          await this.botFlow.continueAfterOperatorTerm(id);
        },
      );
    }

    return { token, outcome };
  }

  private publicStatus(acceptance: OperatorTermAcceptance): OperatorAcceptanceSummary['status'] {
    if (acceptance.isExpired()) return 'EXPIRED';
    if (acceptance.status !== 'PENDING') return acceptance.status;
    const proposal: CreditProposal = acceptance.proposal;
    const current: string | undefined = proposal.operator?.id;
    if (!OPERATOR_TERM_OPEN_STATUSES.includes(proposal.status)) return 'REVOKED';
    if (current && current !== acceptance.operator.id) return 'REVOKED';
    return 'PENDING';
  }

  /** Aceitar exige assinatura: uma nova (vira a assinatura salva) ou a já salva. */
  private async applySignature(
    acceptance: OperatorTermAcceptance,
    input: AcceptanceSignatureInput,
  ): Promise<void> {
    const operator = acceptance.operator;
    if (input.signature) {
      const stored = await this.storage.saveSignature(
        decodeSignatureDataUrl(input.signature),
        operator.id,
      );
      operator.signatureKey = stored.key;
      operator.signatureUpdatedAt = new Date();
      acceptance.signatureKey = stored.key;
      acceptance.signatureSource = 'new';
      return;
    }
    if (input.useSavedSignature && operator.signatureKey) {
      acceptance.signatureKey = operator.signatureKey;
      acceptance.signatureSource = 'saved';
      return;
    }
    throw new BadRequestException(SIGNATURE_REQUIRED_MESSAGE);
  }
}
