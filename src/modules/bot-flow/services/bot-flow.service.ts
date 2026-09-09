import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable, Logger } from '@nestjs/common';
import { InactiveCompanyException } from '../../../errors/inactive-company.exception';
import { InvalidDocumentException } from '../../../errors/invalid-document.exception';
import { InvalidMoneyException } from '../../../errors/invalid-money.exception';
import { Document } from '../../../value-objects/document.vo';
import { Money } from '../../../value-objects/money.vo';
import { Phone } from '../../../value-objects/phone.vo';
import { Client } from '../../clients/entities/client.entity';
import { ClientClass } from '../../clients/entities/client-class.entity';
import { nextClientCode } from '../../clients/utils/client-code.util';
import { CreditProposal } from '../../proposals/entities/credit-proposal.entity';
import {
  type CreditOffer,
  CreditOfferService,
} from '../../proposals/services/credit-offer.service';
import { ConsultationLog, type ConsultationOutcome } from '../../whatsapp/entities/consultation-log.entity';
import { WhatsappProvider } from '../../whatsapp/providers/whatsapp.provider';
import { BotSession } from '../entities/bot-session.entity';
import {
  DOCUMENT_NOT_FOUND_MESSAGE,
  INACTIVE_COMPANY_MESSAGE,
  INDICATION_CPF_PROMPT,
  INDICATION_NAME_PROMPT,
  INDICATION_PHONE_PROMPT,
  INVALID_DOCUMENT_MESSAGE,
  INVALID_SESSION_MESSAGE,
  indication_already_registered_message,
  indication_success_message,
  NO_ACTIVE_PRODUCT_MESSAGE,
  new_user_menu_message,
  PARTNER_INVALID_OPTION_MESSAGE,
  partner_menu_message,
  REGISTRATION_COMPANY_PROMPT,
  REGISTRATION_EMAIL_PROMPT,
  REGISTRATION_NAME_PROMPT,
  REGISTRATION_PHONE_PROMPT,
  registration_success_message,
  WELCOME_MESSAGE,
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
  externalId?: string;
  outbox: OutboundMessage[];
}

/**
 * State-machine driven conversation flow.
 *
 * Each inbound message is processed inside a single database transaction guarded
 * by a per-phone advisory lock, so concurrent messages from the same sender are
 * serialized and every step transition, temporary datum and chained save
 * (indications, registrations, proposals) commits atomically. Replies are
 * collected in an outbox and only delivered after the transaction commits.
 */
@Injectable()
export class BotFlowService {
  private readonly logger: Logger = new Logger(BotFlowService.name);

  public constructor(
    private readonly em: EntityManager,
    private readonly whatsappProvider: WhatsappProvider,
    private readonly creditOfferService: CreditOfferService,
  ) {}

  public async handleMessage(phone: string, text: string, externalId?: string): Promise<void> {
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
          externalId,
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
      case 'PARTNER_CHOOSING_ACTION':
        return this.handlePartnerChoosingAction(context);
      case 'AWAITING_INDICATION_CPF':
        return this.handleAwaitingIndicationCpf(context);
      case 'AWAITING_INDICATION_NAME':
        return this.handleAwaitingIndicationName(context);
      case 'AWAITING_INDICATION_PHONE':
        return this.handleAwaitingIndicationPhone(context);
      case 'NEW_USER_CHOOSING_OPTION':
        return this.handleNewUserChoosingOption(context);
      case 'CLIENT_REGISTERING_NAME':
        return this.handleClientRegisteringName(context);
      case 'CLIENT_REGISTERING_PHONE':
        return this.handleClientRegisteringPhone(context);
      case 'CLIENT_REGISTERING_EMAIL':
        return this.handleClientRegisteringEmail(context);
      case 'CLIENT_REGISTERING_COMPANY':
        return this.handleClientRegisteringCompany(context);
      case 'WAITING_AMOUNT':
        return this.handleWaitingAmount(context);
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
      session.setDocumentNumber(document.value);
      session.setCurrentStep('NEW_USER_CHOOSING_OPTION');
      this.reply(outbox, phone, new_user_menu_message(document.getFormatted()));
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
    session.setDocumentNumber(document.value);

    if (this.isPartner(client)) {
      session.setCurrentStep('PARTNER_CHOOSING_ACTION');
      this.reply(outbox, phone, partner_menu_message(client.name));
      return;
    }

    await this.presentCreditOffer(context, client);
  }

  private async handlePartnerChoosingAction(context: FlowContext): Promise<void> {
    const { em, session, phone, text, outbox } = context;
    const choice: string = text.trim();

    if (choice === '1') {
      session.setCurrentStep('AWAITING_INDICATION_CPF');
      this.reply(outbox, phone, INDICATION_CPF_PROMPT);
      return;
    }

    if (choice === '2') {
      const client: Client | null = await this.findSessionClient(em, session);
      if (!client) {
        session.reset();
        this.reply(outbox, phone, INVALID_SESSION_MESSAGE);
        return;
      }
      await this.presentPartnerProfile(context, client);
      return;
    }

    if (choice === '3') {
      const client: Client | null = await this.findSessionClient(em, session);
      if (!client) {
        session.reset();
        this.reply(outbox, phone, INVALID_SESSION_MESSAGE);
        return;
      }
      await this.presentCreditOffer(context, client);
      return;
    }

    this.reply(outbox, phone, PARTNER_INVALID_OPTION_MESSAGE);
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
      const partner: Client | null = await this.findSessionClient(em, session);
      session.setCurrentStep('PARTNER_CHOOSING_ACTION');
      this.reply(outbox, phone, indication_already_registered_message(document.getFormatted()));
      this.reply(outbox, phone, partner_menu_message(partner?.name ?? 'parceiro'));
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
      session.setCurrentStep('PARTNER_CHOOSING_ACTION');
      this.reply(outbox, phone, indication_already_registered_message(documentNumber));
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
    session.setCurrentStep('PARTNER_CHOOSING_ACTION');

    this.reply(
      outbox,
      phone,
      indication_success_message(name, document.getFormatted(), indicatedPhone.getFormatted()),
    );
  }

  private async handleNewUserChoosingOption(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;
    const choice: string = text.trim();

    if (choice === '1') {
      session.setCurrentStep('CLIENT_REGISTERING_NAME');
      this.reply(outbox, phone, REGISTRATION_NAME_PROMPT);
      return;
    }

    if (choice === '2') {
      session.reset();
      this.reply(
        outbox,
        phone,
        'Para se tornar um Parceiro Autorizado e indicar terceiros, fale com nosso time em creditamos.com.br/parceiros. Envie seu CPF ou CNPJ para recomeçar.',
      );
      return;
    }

    const documentNumber: string | undefined = session.documentNumber;
    const formatted: string = documentNumber ? Document.create(documentNumber).getFormatted() : '';
    this.reply(outbox, phone, new_user_menu_message(formatted));
  }

  private async handleClientRegisteringName(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;
    const name: string = text.trim();

    if (name.length < MIN_NAME_LENGTH) {
      this.reply(outbox, phone, REGISTRATION_NAME_PROMPT);
      return;
    }

    session.setTempData('clientName', name);
    session.setCurrentStep('CLIENT_REGISTERING_PHONE');
    this.reply(outbox, phone, REGISTRATION_PHONE_PROMPT);
  }

  private async handleClientRegisteringPhone(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;

    let clientPhone: Phone;
    try {
      clientPhone = Phone.create(text);
    } catch {
      this.reply(outbox, phone, REGISTRATION_PHONE_PROMPT);
      return;
    }

    session.setTempData('clientPhone', clientPhone.value);
    session.setCurrentStep('CLIENT_REGISTERING_EMAIL');
    this.reply(outbox, phone, REGISTRATION_EMAIL_PROMPT);
  }

  private async handleClientRegisteringEmail(context: FlowContext): Promise<void> {
    const { session, phone, text, outbox } = context;
    const email: string = text.trim();

    if (!this.isValidEmail(email)) {
      this.reply(outbox, phone, REGISTRATION_EMAIL_PROMPT);
      return;
    }

    session.setTempData('clientEmail', email);
    session.setCurrentStep('CLIENT_REGISTERING_COMPANY');
    this.reply(outbox, phone, REGISTRATION_COMPANY_PROMPT);
  }

  private async handleClientRegisteringCompany(context: FlowContext): Promise<void> {
    const { em, session, phone, text, outbox } = context;
    const companyName: string = text.trim();

    if (companyName.length < 2) {
      this.reply(outbox, phone, REGISTRATION_COMPANY_PROMPT);
      return;
    }

    const documentNumber: string | undefined = session.documentNumber;
    const name: string | undefined = session.getTempDataKey<string>('clientName');
    const clientPhone: string | undefined = session.getTempDataKey<string>('clientPhone');
    const clientEmail: string | undefined = session.getTempDataKey<string>('clientEmail');

    if (!documentNumber || !name || !clientPhone || !clientEmail) {
      session.reset();
      this.reply(outbox, phone, INVALID_SESSION_MESSAGE);
      return;
    }

    const existing: Client | null = await em.findOne(Client, {
      documentNumber,
      isActive: true,
    });

    if (existing) {
      if (!Phone.matches(phone, existing.phone)) {
        await this.logConsultation(em, phone, documentNumber, 'DENIED');
        session.reset();
        this.reply(outbox, phone, DOCUMENT_NOT_FOUND_MESSAGE);
        return;
      }
      await this.logConsultation(em, phone, documentNumber, 'GRANTED');
      session.clearTempData();
      await this.presentCreditOffer(context, existing);
      return;
    }

    const document: Document = Document.create(documentNumber);
    const consumidorFinalClass: ClientClass | null = await em.findOne(ClientClass, {
      code: CONSUMIDOR_FINAL_CLASS_CODE,
      isActive: true,
    });
    const client: Client = Client.create({
      code: await nextClientCode(em),
      class: consumidorFinalClass ?? undefined,
      personType: document.isCpf() ? 'INDIVIDUAL' : 'CORPORATE',
      documentNumber: document.value,
      name,
      phone: clientPhone,
    });

    em.persist(client);
    await this.logConsultation(em, phone, document.value, 'GRANTED');

    session.clearTempData();

    let offer: CreditOffer | null = null;
    try {
      offer = await this.creditOfferService.buildOffer(client);
    } catch (error: unknown) {
      if (error instanceof InactiveCompanyException) {
        session.reset();
        this.reply(outbox, phone, registration_success_message(name));
        return;
      }
      throw error;
    }

    if (!offer) {
      session.reset();
      this.reply(outbox, phone, registration_success_message(name));
      return;
    }

    session.setCurrentStep('WAITING_AMOUNT');
    this.reply(
      outbox,
      phone,
      `Cadastro realizado com sucesso, ${name}! Empresa: ${companyName}\n\n` +
        `Seu limite pré-aprovado é ${this.formatBrl(offer.preApprovedLimit.toString())}. ` +
        'Qual valor você gostaria de solicitar? (ou digite "0" para recomeçar)',
    );
  }

  private async handleWaitingAmount(context: FlowContext): Promise<void> {
    const { em, session, phone, text, externalId, outbox } = context;

    let money: Money;
    try {
      money = this.parseAmount(text);
    } catch (error: unknown) {
      if (error instanceof InvalidMoneyException) {
        if (this.looksLikeDocument(text)) {
          this.reply(
            outbox,
            phone,
            'A etapa de documento já foi concluída. Agora envie o valor do crédito que você quer, ou digite "0" para recomeçar.',
          );
          return;
        }
        this.reply(
          outbox,
          phone,
          'O valor enviado é inválido. Envie um valor monetário válido, por exemplo 2500 ou 12.500,00, ou digite "0" para recomeçar.',
        );
        return;
      }
      throw error;
    }

    const documentNumber: string | undefined = session.documentNumber;
    if (!documentNumber) {
      session.reset();
      this.reply(outbox, phone, INVALID_SESSION_MESSAGE);
      return;
    }

    const client: Client | null = await em.findOne(Client, {
      documentNumber,
      isActive: true,
    });

    if (!client) {
      session.reset();
      this.reply(outbox, phone, INVALID_SESSION_MESSAGE);
      return;
    }

    if (!Phone.matches(phone, client.phone)) {
      this.logger.warn(`Ownership mismatch at amount step (phone: ${phone})`);
      await this.logConsultation(em, phone, documentNumber, 'DENIED');
      session.reset();
      this.reply(outbox, phone, DOCUMENT_NOT_FOUND_MESSAGE);
      return;
    }

    if (externalId) {
      const duplicate: CreditProposal | null = await em.findOne(CreditProposal, {
        externalKey: externalId,
      });
      if (duplicate) {
        this.logger.log(`Duplicate proposal attempt for externalId ${externalId} — skipped`);
        return;
      }
    }

    let offer: CreditOffer | null;
    try {
      offer = await this.creditOfferService.buildOffer(client);
    } catch (error: unknown) {
      if (error instanceof InactiveCompanyException) {
        session.reset();
        this.reply(outbox, phone, INACTIVE_COMPANY_MESSAGE);
        return;
      }
      throw error;
    }

    if (!offer) {
      this.reply(outbox, phone, NO_ACTIVE_PRODUCT_MESSAGE);
      return;
    }

    const proposal: CreditProposal = CreditProposal.create({
      client,
      product: offer.product,
      requestedAmount: money,
      preApprovedLimit: offer.preApprovedLimit,
      status: 'PENDING',
      externalKey: externalId,
    });

    em.persist(proposal);
    em.remove(session);

    this.reply(
      outbox,
      phone,
      `Sua proposta de ${this.formatBrl(money.toString())} foi criada com sucesso. Seu pedido está em análise.`,
    );
  }

  private async presentCreditOffer(context: FlowContext, client: Client): Promise<void> {
    const { session, phone, outbox } = context;

    let offer: CreditOffer | null;
    try {
      offer = await this.creditOfferService.buildOffer(client);
    } catch (error: unknown) {
      if (error instanceof InactiveCompanyException) {
        session.reset();
        this.reply(outbox, phone, INACTIVE_COMPANY_MESSAGE);
        return;
      }
      throw error;
    }

    if (!offer) {
      session.setCurrentStep('WAITING_DOCUMENT');
      this.reply(outbox, phone, NO_ACTIVE_PRODUCT_MESSAGE);
      return;
    }

    session.setCurrentStep('WAITING_AMOUNT');

    const company: string = client.headquarters?.name ?? client.name;
    this.reply(
      outbox,
      phone,
      `Olá, ${client.name} da empresa ${company}. Seu limite pré-aprovado é ${this.formatBrl(
        offer.preApprovedLimit.toString(),
      )}. Qual valor você gostaria de solicitar? (ou digite "0" para recomeçar)`,
    );
  }

  private async presentPartnerProfile(context: FlowContext, client: Client): Promise<void> {
    const { phone, outbox } = context;
    const document: Document = Document.create(client.documentNumber);

    let limitText = 'Sem limite pré-aprovado no momento.';
    try {
      const offer: CreditOffer | null = await this.creditOfferService.buildOffer(client);
      if (offer) {
        limitText = `Limite pré-aprovado: ${this.formatBrl(offer.preApprovedLimit.toString())}`;
      }
    } catch {
      // partners without an active company binding have no offer yet
    }

    const clientPhone: string = client.phone
      ? Phone.create(client.phone).getFormatted()
      : 'não informado';

    this.reply(
      outbox,
      phone,
      'Seu perfil:\n' +
        `Nome: ${client.name}\n` +
        `Documento: ${document.getFormatted()}\n` +
        `Telefone: ${clientPhone}\n` +
        `${limitText}`,
    );
    this.reply(outbox, phone, partner_menu_message(client.name));
  }

  private async findSessionClient(em: EntityManager, session: BotSession): Promise<Client | null> {
    if (!session.documentNumber) {
      return null;
    }
    return em.findOne(Client, { documentNumber: session.documentNumber, isActive: true });
  }

  private async acquireSession(em: EntityManager, phone: string): Promise<BotSession> {
    let session: BotSession | null = await em.findOne(BotSession, { phone });

    if (session && session.isExpired()) {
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

  private isValidEmail(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  private parseAmount(message: string): Money {
    const input: string = message.trim().replace(/[^\d.,]/g, '');
    if (!input) {
      throw new InvalidMoneyException('Invalid monetary value');
    }

    const hasComma: boolean = input.includes(',');
    let normalized: string;

    if (hasComma) {
      normalized = input.replace(/\./g, '').replace(',', '.');
    } else if (input.includes('.')) {
      const lastDot: number = input.lastIndexOf('.');
      const decimals: number = input.length - lastDot - 1;
      if (decimals === 2) {
        normalized = input.replace(/\./g, '').replace(/(\d{2})$/, '.$1');
      } else if (decimals === 3) {
        normalized = input.replace(/\./g, '');
      } else {
        normalized = input;
      }
    } else {
      normalized = input;
    }

    return Money.create(normalized);
  }

  private looksLikeDocument(message: string): boolean {
    const digits: string = message.replace(/\D/g, '');
    return digits.length === 11 || digits.length === 14;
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

  private formatBrl(value: string): string {
    const [integers, decimals]: string[] = value.split('.');
    const grouped: string = integers.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `R$ ${grouped},${decimals ?? '00'}`;
  }
}
