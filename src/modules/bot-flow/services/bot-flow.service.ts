import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable, Logger } from '@nestjs/common';
import { InvalidDocumentException } from '../../../errors/invalid-document.exception';
import { Document } from '../../../value-objects/document.vo';
import { Phone } from '../../../value-objects/phone.vo';
import { Client } from '../../clients/entities/client.entity';
import { ClientClass } from '../../clients/entities/client-class.entity';
import { nextClientCode } from '../../clients/utils/client-code.util';
import {
  ConsultationLog,
  type ConsultationOutcome,
} from '../../whatsapp/entities/consultation-log.entity';
import { WhatsappProvider } from '../../whatsapp/providers/whatsapp.provider';
import { BotSession } from '../entities/bot-session.entity';
import {
  DOCUMENT_NOT_FOUND_MESSAGE,
  INDICATION_CPF_PROMPT,
  INDICATION_NAME_PROMPT,
  INDICATION_PHONE_PROMPT,
  INVALID_DOCUMENT_MESSAGE,
  INVALID_SESSION_MESSAGE,
  NOT_A_PARTNER_MESSAGE,
  PARTNER_NOT_FOUND_MESSAGE,
  WELCOME_MESSAGE,
  indication_already_registered_message,
  indication_success_message,
  partner_authenticated_message,
} from '../messages/bot-messages';

const SESSION_TTL_MS: number = 10 * 60 * 1000;
const CONSUMIDOR_FINAL_CLASS_CODE: string = '1';
const PARCEIRO_CLASS_CODE: string = '2';
const PARTNER_SUBCLASS_CODE: string = '1.11';
const CANCEL_COMMANDS: string[] = ['0', 'sair', 'cancelar', 'reiniciar', 'menu'];
const MIN_NAME_LENGTH: number = 3;

interface OutboundMessage {
  phone: string;
  text: string;
}

interface FlowContext {
  em: EntityManager;
  session: BotSession;
  phone: string;
  text: string;
  outbox: OutboundMessage[];
}

/**
 * State-machine driven conversation flow.
 *
 * The WhatsApp channel is exclusive to Authorized Partners: a partner
 * identifies themselves with their CPF/CNPJ and indicates people or companies
 * (CPF/CNPJ, name/trade name and phone) that get saved as leads. Credit
 * consultation, self-registration and proposal creation happen elsewhere.
 *
 * Each inbound message is processed inside a single database transaction guarded
 * by a per-phone advisory lock, so concurrent messages from the same sender are
 * serialized and every step transition, temporary datum and chained save
 * (indications) commits atomically. Replies are collected in an outbox and only
 * delivered after the transaction commits.
 */
@Injectable()
export class BotFlowService {
  private readonly logger: Logger = new Logger(BotFlowService.name);

  public constructor(
    private readonly em: EntityManager,
    private readonly whatsappProvider: WhatsappProvider,
  ) {}

  public async handleMessage(phone: string, text: string): Promise<void> {
    const canonicalPhone: string = Phone.canonical(phone);
    const cleanText: string = text.trim();
    const outbox: OutboundMessage[] = [];

    if (cleanText.length === 0) {
      return;
    }

    await this.em.transactional(
      async (em) => {
        await em
          .getConnection()
          .execute('SELECT pg_advisory_xact_lock(hashtext(?))', [canonicalPhone]);

        const session: BotSession = await this.acquireSession(em, canonicalPhone);
        session.setExpiresAt(new Date(Date.now() + SESSION_TTL_MS));

        if (this.isCancelCommand(cleanText)) {
          session.reset();
          this.reply(outbox, canonicalPhone, WELCOME_MESSAGE);
          return;
        }

        const context: FlowContext = {
          em,
          session,
          phone: canonicalPhone,
          text: cleanText,
          outbox,
        };

        await this.dispatch(context);
      },
      { clear: true },
    );

    await this.flushOutbox(outbox);
  }

  private async dispatch(context: FlowContext): Promise<void> {
    const step = context.session.currentStep;
    this.logger.log(`Step ${step} for ${context.phone}: "${context.text}"`);

    switch (step) {
      case 'IDLE':
      case 'WAITING_DOCUMENT':
        return this.handleDocumentInput(context);
      case 'AWAITING_INDICATION_CPF':
        return this.handleAwaitingIndicationCpf(context);
      case 'AWAITING_INDICATION_NAME':
        return this.handleAwaitingIndicationName(context);
      case 'AWAITING_INDICATION_PHONE':
        return this.handleAwaitingIndicationPhone(context);
      default:
        this.logger.warn(`Unknown step ${String(step)}, resetting session`);
        context.session.reset();
        this.reply(context.outbox, context.phone, WELCOME_MESSAGE);
        return;
    }
  }

  private async handleDocumentInput(context: FlowContext): Promise<void> {
    const { em, session, phone, text, outbox } = context;

    let document: Document;
    try {
      document = Document.create(text);
    } catch (error: unknown) {
      if (error instanceof InvalidDocumentException) {
        await this.logConsultation(em, phone, undefined, 'INVALID');
        this.reply(
          outbox,
          phone,
          session.currentStep === 'IDLE' ? WELCOME_MESSAGE : INVALID_DOCUMENT_MESSAGE,
        );
        return;
      }
      throw error;
    }

    const client: Client | null = await em.findOne(
      Client,
      { documentNumber: document.value, isActive: true },
      { populate: ['headquarters', 'class', 'subclass'] },
    );

    if (!client) {
      await this.logConsultation(em, phone, document.value, 'NOT_FOUND');
      session.reset();
      this.reply(outbox, phone, PARTNER_NOT_FOUND_MESSAGE);
      return;
    }

    if (!Phone.matches(phone, client.phone)) {
      this.logger.warn(`Ownership mismatch for document ${document.value}`);
      await this.logConsultation(em, phone, document.value, 'DENIED');
      session.reset();
      this.reply(outbox, phone, DOCUMENT_NOT_FOUND_MESSAGE);
      return;
    }

    await this.logConsultation(em, phone, document.value, 'GRANTED');

    if (!this.isPartner(client)) {
      session.reset();
      this.reply(outbox, phone, NOT_A_PARTNER_MESSAGE);
      return;
    }

    session.setDocumentNumber(document.value);
    session.setCurrentStep('AWAITING_INDICATION_CPF');
    this.reply(outbox, phone, partner_authenticated_message(client.name));
  }

  private async handleAwaitingIndicationCpf(context: FlowContext): Promise<void> {
    const { em, session, phone, text, outbox } = context;

    let document: Document;
    try {
      document = Document.create(text);
    } catch (error: unknown) {
      if (error instanceof InvalidDocumentException) {
        this.reply(outbox, phone, INDICATION_CPF_PROMPT);
        return;
      }
      throw error;
    }

    const alreadyRegistered: Client | null = await em.findOne(Client, {
      documentNumber: document.value,
      isActive: true,
    });

    if (alreadyRegistered) {
      session.setCurrentStep('AWAITING_INDICATION_CPF');
      this.reply(outbox, phone, indication_already_registered_message(document.getFormatted()));
      return;
    }

    session.setTempData('indicationDocument', document.value);
    session.setCurrentStep('AWAITING_INDICATION_NAME');
    this.reply(outbox, phone, INDICATION_NAME_PROMPT);
  }

  private async handleAwaitingIndicationName(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;
    const name: string = text.trim();

    if (name.length < MIN_NAME_LENGTH) {
      this.reply(outbox, phone, INDICATION_NAME_PROMPT);
      return;
    }

    session.setTempData('indicationName', name);
    session.setCurrentStep('AWAITING_INDICATION_PHONE');
    this.reply(outbox, phone, INDICATION_PHONE_PROMPT);
  }

  private async handleAwaitingIndicationPhone(context: FlowContext): Promise<void> {
    const { em, session, phone, text, outbox } = context;

    let indicatedPhone: Phone;
    try {
      indicatedPhone = Phone.create(text);
    } catch {
      this.reply(outbox, phone, INDICATION_PHONE_PROMPT);
      return;
    }

    const documentNumber: string | undefined = session.getTempDataKey<string>('indicationDocument');
    const name: string | undefined = session.getTempDataKey<string>('indicationName');

    if (!documentNumber || !name) {
      session.reset();
      this.reply(outbox, phone, INVALID_SESSION_MESSAGE);
      return;
    }

    const alreadyRegistered: Client | null = await em.findOne(Client, {
      documentNumber,
      isActive: true,
    });

    if (alreadyRegistered) {
      session.clearTempData();
      session.setCurrentStep('AWAITING_INDICATION_CPF');
      this.reply(
        outbox,
        phone,
        indication_already_registered_message(Document.create(documentNumber).getFormatted()),
      );
      return;
    }

    const document: Document = Document.create(documentNumber);
    const consumidorFinalClass: ClientClass | null = await em.findOne(ClientClass, {
      code: CONSUMIDOR_FINAL_CLASS_CODE,
      isActive: true,
    });
    const indicated: Client = Client.create({
      code: await nextClientCode(em),
      class: consumidorFinalClass ?? undefined,
      personType: document.isCpf() ? 'INDIVIDUAL' : 'CORPORATE',
      documentNumber: document.value,
      name,
      phone: indicatedPhone.value,
    });

    em.persist(indicated);
    await this.logConsultation(em, phone, document.value, 'GRANTED');

    session.clearTempData();
    session.setCurrentStep('AWAITING_INDICATION_CPF');

    this.reply(
      outbox,
      phone,
      indication_success_message(name, document.getFormatted(), indicatedPhone.getFormatted()),
    );
  }

  private async acquireSession(em: EntityManager, phone: string): Promise<BotSession> {
    let session: BotSession | null = await em.findOne(BotSession, { phone });

    if (session?.isExpired()) {
      await em.remove(session);
      session = null;
    }

    if (!session) {
      session = BotSession.create({ phone, expiresAt: new Date(Date.now() + SESSION_TTL_MS) });
      em.persist(session);
    }

    return session;
  }

  private isPartner(client: Client): boolean {
    return (
      client.subclass?.code === PARTNER_SUBCLASS_CODE || client.class?.code === PARCEIRO_CLASS_CODE
    );
  }

  private isCancelCommand(text: string): boolean {
    return CANCEL_COMMANDS.includes(text.trim().toLowerCase());
  }

  private async logConsultation(
    em: EntityManager,
    phone: string,
    documentNumber: string | undefined,
    outcome: ConsultationOutcome,
  ): Promise<void> {
    em.persist(ConsultationLog.create({ phone, documentNumber, outcome }));
  }

  private reply(outbox: OutboundMessage[], phone: string, text: string): void {
    outbox.push({ phone, text });
  }

  private async flushOutbox(outbox: OutboundMessage[]): Promise<void> {
    for (const message of outbox) {
      await this.whatsappProvider.sendMessage(message.phone, message.text);
    }
  }
}