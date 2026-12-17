import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { runAfterResponse } from '../../../common/utils/after-response';
import { ProposalStatus, ProposalStatusEnum } from '../../../value-objects/proposal-status.vo';
import type { ClientPersonType } from '../../clients/entities/client-class.entity';
import { StorageService } from '../../storage/storage.service';
import {
  ASSET_TYPE_LABELS,
  type AssetType,
  CreditProposal,
} from '../entities/credit-proposal.entity';
import { PROPOSAL_EVENT_TYPES, ProposalEvent } from '../entities/proposal-event.entity';
import { noticeStage } from '../stages/proposal-stages';
import {
  FORWARD_POPULATE,
  OperatorAssignmentService,
  type OperatorNotification,
} from './operator-assignment.service';

export interface AcceptanceSummary {
  token: string;
  status: string;
  clientName: string;
  personType: string;
  /** CPF com os dígitos do meio escondidos (`***.456.789-**`) ou CNPJ completo. */
  clientDocument: string;
  /** E-mail com parte do usuário escondida (`jo***@exemplo.com`). */
  clientEmail: string | null;
  /** Parceiro que indicou o cliente; o CPF de parceiro pessoa física não é exibido. */
  partner: { name: string; document: string | null } | null;
  /** O cliente já tem uma assinatura salva, que pode reaproveitar neste aceite. */
  hasSavedSignature: boolean;
  productName: string | null;
  /** F24: no Seguro Saúde a página não mostra valor nem bem. */
  productKind: 'CREDIT' | 'HEALTH';
  /** F24: quantas pessoas a cotação cobre (só a contagem: as idades não vão ao link público). */
  healthLives: number | null;
  // Sem o banco (F01): o link é público e o cliente não deve saber para qual banco vai.
  requestedAmount: string;
  downPayment: string | null;
  assetType: string | null;
  assetTypeLabel: string | null;
  licensePlate: string | null;
}

/**
 * O link do aceite é público (só o token protege), então o resumo não expõe
 * dados pessoais completos: o CPF mostra só os 6 dígitos do meio e o e-mail
 * só o começo do usuário. CNPJ é dado público e aparece inteiro.
 */
export function maskAcceptanceDocument(document: string): string {
  const digits: string = document.replace(/\D/g, '');
  if (digits.length === 14) {
    return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  }
  if (digits.length === 11) {
    return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
  }
  return '***';
}

export function maskAcceptanceEmail(email: string | null | undefined): string | null {
  const value: string = email?.trim() ?? '';
  const at: number = value.lastIndexOf('@');
  if (at < 1) return null;
  const user: string = value.slice(0, at);
  const visible: string = user.slice(0, Math.min(2, user.length - 1) || 1);
  return `${visible}***${value.slice(at)}`;
}

/** Assinatura enviada com a aprovação: nova (data URL PNG) ou a já salva. */
export interface AcceptanceSignatureInput {
  signature?: string;
  useSavedSignature?: boolean;
  /** Versão do Termo de Autorização aceita. */
  termVersion?: string;
}

/** Quem confirmou: guardado no histórico da proposta como prova do aceite. */
export interface AcceptanceRequestInfo {
  ip?: string;
  userAgent?: string;
}

export const SIGNATURE_REQUIRED_MESSAGE = 'Assine no campo de assinatura para confirmar';

/** Converte a data URL PNG do navegador nos bytes da imagem. */
export function decodeSignatureDataUrl(dataUrl: string): Buffer {
  const match: RegExpExecArray | null = /^data:image\/png;base64,([A-Za-z0-9+/]+=*)$/.exec(dataUrl);
  if (!match) throw new BadRequestException('A assinatura deve ser uma imagem PNG');
  return Buffer.from(match[1], 'base64');
}

export type AcceptanceDecisionOutcome =
  | 'accepted'
  | 'rejected'
  | 'already-accepted'
  | 'already-rejected'
  | 'invalid-state';

@Injectable()
export class AcceptanceService {
  private readonly logger: Logger = new Logger(AcceptanceService.name);

  public constructor(
    @InjectRepository(CreditProposal)
    private readonly repo: EntityRepository<CreditProposal>,
    private readonly em: EntityManager,
    private readonly assignment: OperatorAssignmentService,
    private readonly storage: StorageService,
  ) {}

  public async getByToken(token: string): Promise<AcceptanceSummary | null> {
    const proposal: CreditProposal | null = await this.repo.findOne(
      { acceptanceToken: token },
      { populate: ['client', 'partner', 'product', 'productSubclass'] },
    );

    if (!proposal) {
      return null;
    }

    return buildAcceptanceSummary(proposal);
  }

  /**
   * Assinatura salva do cliente, para a página mostrar e o cliente reaproveitar.
   * Só enquanto a proposta aguarda o aceite: depois o link não a expõe mais.
   */
  public async getSavedSignature(token: string): Promise<Uint8Array | null> {
    const proposal: CreditProposal | null = await this.repo.findOne(
      { acceptanceToken: token },
      { populate: ['client'] },
    );
    const key: string | undefined = proposal?.client.signatureKey;
    if (!proposal || !key) return null;
    if (!ProposalStatus.create(proposal.status).isAwaitingAcceptance()) return null;
    return this.storage.readSignature(key);
  }

  /** Assinatura usada no aceite da proposta (painel). */
  public async getAcceptanceSignature(proposalId: string): Promise<Uint8Array | null> {
    const proposal: CreditProposal | null = await this.repo.findOne({ id: proposalId });
    if (!proposal?.acceptanceSignatureKey) return null;
    return this.storage.readSignature(proposal.acceptanceSignatureKey);
  }

  public async decide(
    token: string,
    decision: 'approve' | 'reject',
    signatureInput: AcceptanceSignatureInput = {},
    request: AcceptanceRequestInfo = {},
  ): Promise<{ token: string; outcome: AcceptanceDecisionOutcome; status: string }> {
    let outcome: AcceptanceDecisionOutcome = 'invalid-state';
    let status: string = '';
    let messages: OperatorNotification[] = [];

    await this.em.transactional(async (em) => {
      const proposal: CreditProposal | null = await em.findOne(
        CreditProposal,
        { acceptanceToken: token },
        { populate: [...FORWARD_POPULATE] },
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
        const signatureKey: string = await this.resolveSignature(proposal, signatureInput);
        const next: ProposalStatus = current.transitionTo(ProposalStatusEnum.SUBMITTED);
        proposal.status = next.toString();
        proposal.acceptedAt = new Date();
        proposal.acceptanceSignatureKey = signatureKey;
        proposal.updatedAt = new Date();
        em.persist(
          ProposalEvent.create({
            proposal,
            type: PROPOSAL_EVENT_TYPES.CLIENT_ACCEPTED,
            payload: {
              decision,
              acceptedAt: proposal.acceptedAt.toISOString(),
              signature: signatureInput.signature ? 'new' : 'saved',
              termVersion: signatureInput.termVersion ?? null,
              ip: request.ip ?? null,
              userAgent: request.userAgent?.slice(0, 300) ?? null,
            },
          }),
        );

        // F27 e F17: direto para o banco da vez e o operador dele pelo DDD (F07).
        const forwarded = await this.assignment.forward(em, proposal);
        outcome = 'accepted';
        status = forwarded.status;
        // F16: "cliente autorizou" para o parceiro e o cliente, e o aviso ao operador.
        messages = [...noticeStage(em, proposal, 'CLIENT_AUTHORIZED'), ...forwarded.messages];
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
        messages = noticeStage(em, proposal, 'CLIENT_DECLINED');
        outcome = 'rejected';
        status = next.toString();
      }
    });

    // F41: a página recebe a resposta já; os avisos saem logo depois.
    runAfterResponse(this.logger, `Avisos do aceite ${token.slice(0, 8)}`, () =>
      this.assignment.notifyAll(messages),
    );

    return { token, outcome, status };
  }

  /**
   * Aprovar exige assinatura: uma nova (salva como a assinatura do cliente,
   * para os próximos aceites) ou a que o cliente já tem salva.
   */
  private async resolveSignature(
    proposal: CreditProposal,
    input: AcceptanceSignatureInput,
  ): Promise<string> {
    if (input.signature) {
      const stored = await this.storage.saveSignature(
        decodeSignatureDataUrl(input.signature),
        proposal.client.id,
      );
      proposal.client.signatureKey = stored.key;
      proposal.client.signatureUpdatedAt = new Date();
      return stored.key;
    }
    if (input.useSavedSignature && proposal.client.signatureKey) {
      return proposal.client.signatureKey;
    }
    throw new BadRequestException(SIGNATURE_REQUIRED_MESSAGE);
  }
}

/** Resumo público do aceite. Não leva o banco (F01). */
export function buildAcceptanceSummary(proposal: CreditProposal): AcceptanceSummary {
  const assetType: AssetType | undefined = proposal.assetType as AssetType | undefined;

  return {
    token: proposal.acceptanceToken ?? '',
    status: proposal.status,
    clientName: proposal.client.name,
    personType: proposal.client.personType as ClientPersonType,
    clientDocument: maskAcceptanceDocument(proposal.client.documentNumber),
    clientEmail: maskAcceptanceEmail(proposal.client.email),
    hasSavedSignature: Boolean(proposal.client.signatureKey),
    partner: proposal.partner
      ? {
          name: proposal.partner.name,
          document:
            proposal.partner.documentNumber?.replace(/\D/g, '').length === 14
              ? maskAcceptanceDocument(proposal.partner.documentNumber)
              : null,
        }
      : null,
    productName: proposal.productSubclass?.name ?? proposal.product?.name ?? null,
    productKind: proposal.healthQuote ? 'HEALTH' : 'CREDIT',
    healthLives: proposal.healthQuote?.livesCount ?? null,
    requestedAmount: proposal.getRequestedAmount().toString(),
    downPayment: proposal.getDownPayment()?.toString() ?? null,
    assetType: proposal.assetType ?? null,
    assetTypeLabel: assetType ? ASSET_TYPE_LABELS[assetType] : null,
    licensePlate: proposal.licensePlate ?? null,
  };
}
