import { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { runAfterResponse } from '../../../common/utils/after-response';
import { PartnerTermAcceptance } from '../../bot-flow/entities/partner-term-acceptance.entity';
import { BotFlowService } from '../../bot-flow/services/bot-flow.service';
import { StorageService } from '../../storage/storage.service';
import {
  type AcceptanceRequestInfo,
  type AcceptanceSignatureInput,
  decodeSignatureDataUrl,
  maskAcceptanceDocument,
  SIGNATURE_REQUIRED_MESSAGE,
} from './acceptance.service';

export interface PartnerAcceptanceSummary {
  token: string;
  /** `EXPIRED`: o link venceu antes da decisão; o parceiro pede outro ao bot. */
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED';
  partnerName: string;
  personType: string;
  /** CPF com o começo e o fim escondidos, ou CNPJ completo. */
  partnerDocument: string;
  hasSavedSignature: boolean;
}

export type PartnerDecisionOutcome =
  | 'accepted'
  | 'rejected'
  | 'already-accepted'
  | 'already-rejected'
  | 'expired'
  | 'invalid-state';

/**
 * F08: página do termo do parceiro. O link é público (o token protege), como
 * o do cliente. A assinatura nova fica salva no cadastro do parceiro e pode
 * ser reaproveitada nas próximas indicações.
 */
@Injectable()
export class PartnerAcceptanceService {
  private readonly logger: Logger = new Logger(PartnerAcceptanceService.name);

  public constructor(
    private readonly em: EntityManager,
    private readonly storage: StorageService,
    private readonly botFlow: BotFlowService,
  ) {}

  public async getByToken(token: string): Promise<PartnerAcceptanceSummary | null> {
    const acceptance: PartnerTermAcceptance | null = await this.em
      .fork()
      .findOne(PartnerTermAcceptance, { token }, { populate: ['partner'] });
    if (!acceptance) return null;

    return {
      token: acceptance.token,
      status: acceptance.isExpired() ? 'EXPIRED' : acceptance.status,
      partnerName: acceptance.partner.name,
      personType: acceptance.partner.personType,
      partnerDocument: maskAcceptanceDocument(acceptance.partner.documentNumber),
      hasSavedSignature: Boolean(acceptance.partner.signatureKey),
    };
  }

  /** Assinatura salva do parceiro, só enquanto o termo aguarda a decisão. */
  public async getSavedSignature(token: string): Promise<Uint8Array | null> {
    const acceptance: PartnerTermAcceptance | null = await this.em
      .fork()
      .findOne(PartnerTermAcceptance, { token }, { populate: ['partner'] });
    const key: string | undefined = acceptance?.partner.signatureKey;
    if (!acceptance || !key || acceptance.status !== 'PENDING' || acceptance.isExpired()) {
      return null;
    }
    return this.storage.readSignature(key);
  }

  public async decide(
    token: string,
    decision: 'approve' | 'reject',
    signatureInput: AcceptanceSignatureInput = {},
    request: AcceptanceRequestInfo = {},
  ): Promise<{ token: string; outcome: PartnerDecisionOutcome }> {
    let outcome: PartnerDecisionOutcome = 'invalid-state';
    let decidedId: string | undefined;

    await this.em.transactional(async (em) => {
      const acceptance: PartnerTermAcceptance | null = await em.findOne(
        PartnerTermAcceptance,
        { token },
        { populate: ['partner'] },
      );
      if (!acceptance) return;

      if (acceptance.status === 'ACCEPTED') {
        outcome = 'already-accepted';
        return;
      }
      if (acceptance.status === 'DECLINED') {
        outcome = 'already-rejected';
        return;
      }
      if (acceptance.isExpired()) {
        outcome = 'expired';
        return;
      }

      acceptance.decidedAt = new Date();
      acceptance.ip = request.ip?.slice(0, 64);
      acceptance.userAgent = request.userAgent?.slice(0, 300);

      if (decision === 'approve') {
        await this.applySignature(acceptance, signatureInput);
        acceptance.status = 'ACCEPTED';
        acceptance.termVersion = signatureInput.termVersion?.slice(0, 40);
        outcome = 'accepted';
      } else {
        acceptance.status = 'DECLINED';
        outcome = 'rejected';
      }
      decidedId = acceptance.id;
    });

    if (decidedId) {
      // Depois do commit: a conversa do bot segue (ou encerra). Uma falha aqui
      // não desfaz o aceite; o parceiro continua ao mandar uma mensagem.
      const id: string = decidedId;
      // F41: depois de responder à página.
      runAfterResponse(this.logger, `Falha ao retomar a conversa depois do termo ${id}`, () =>
        this.botFlow.continueAfterPartnerTerm(id),
      );
    }

    return { token, outcome };
  }

  /** Aceitar exige assinatura: uma nova (vira a assinatura salva) ou a já salva. */
  private async applySignature(
    acceptance: PartnerTermAcceptance,
    input: AcceptanceSignatureInput,
  ): Promise<void> {
    const partner = acceptance.partner;
    if (input.signature) {
      const stored = await this.storage.saveSignature(
        decodeSignatureDataUrl(input.signature),
        partner.id,
      );
      partner.signatureKey = stored.key;
      partner.signatureUpdatedAt = new Date();
      acceptance.signatureKey = stored.key;
      acceptance.signatureSource = 'new';
      return;
    }
    if (input.useSavedSignature && partner.signatureKey) {
      acceptance.signatureKey = partner.signatureKey;
      acceptance.signatureSource = 'saved';
      return;
    }
    throw new BadRequestException(SIGNATURE_REQUIRED_MESSAGE);
  }
}
