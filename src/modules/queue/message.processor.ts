import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import type { EntityManager } from '@mikro-orm/postgresql';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { InvalidDocumentException } from '../../errors/invalid-document.exception';
import { InvalidMoneyException } from '../../errors/invalid-money.exception';
import { Document } from '../../value-objects/document.vo';
import { Money } from '../../value-objects/money.vo';
import { Phone } from '../../value-objects/phone.vo';
import { Client } from '../clients/client.entity';
import { Product } from '../products/product.entity';
import { CreditProposal } from '../proposals/credit-proposal.entity';
import type { WhatsappProvider } from '../webhooks/providers/whatsapp.provider';
import {
  DOCUMENT_NOT_FOUND_MESSAGE,
  OWNERSHIP_NOT_VERIFIED_LOG_HINT,
} from '../whatsapp/bot-messages';
import { BotSession } from '../whatsapp/bot-session.entity';
import type { ConsultationOutcome } from '../whatsapp/consultation-log.entity';
import { ConsultationLog } from '../whatsapp/consultation-log.entity';
import { MESSAGE_PROCESSING_QUEUE } from './queue.constants';

interface ProcessCommandJob {
  phone: string;
  message: string;
  externalId?: string;
}

const PRE_APPROVED_LIMIT: string = '10000.00';

@Processor(MESSAGE_PROCESSING_QUEUE)
export class MessageProcessor extends WorkerHost {
  private readonly logger: Logger = new Logger(MessageProcessor.name);

  public constructor(
    @InjectRepository(BotSession)
    private readonly sessionRepo: EntityRepository<BotSession>,

    @InjectRepository(ConsultationLog)
    private readonly consultationLogRepo: EntityRepository<ConsultationLog>,

    @InjectRepository(Client)
    private readonly clientRepo: EntityRepository<Client>,

    @InjectRepository(Product)
    private readonly productRepo: EntityRepository<Product>,

    private readonly em: EntityManager,
    private readonly whatsappProvider: WhatsappProvider,
  ) {
    super();
  }

  public async process(job: Job<ProcessCommandJob>): Promise<void> {
    const { phone, message, externalId } = job.data;

    this.logger.log(`Processing message from ${phone} (job: ${job.id})`);

    if (this.isCancelCommand(message)) {
      await this.resetSession(phone);
      await this.send(phone, 'Sessão reiniciada. Envie seu CPF ou CNPJ para começar de novo.');
      return;
    }

    let session: BotSession | null = await this.sessionRepo.findOne({ phone });

    if (!session || session.isExpired()) {
      if (session) await this.em.remove(session).flush();
      session = BotSession.create({ phone });
      await this.em.persist(session).flush();

      await this.send(phone, 'Bem-vindo à Creditamos. Envie seu CPF ou CNPJ para começar.');
      return;
    }

    if (session.currentStep === 'WAITING_AMOUNT') {
      await this.handleAmount(session, phone, message, externalId);
      return;
    }

    await this.handleDocument(session, phone, message);
  }

  private async handleDocument(session: BotSession, phone: string, message: string): Promise<void> {
    let document: Document;
    try {
      document = Document.create(message);
    } catch (error) {
      if (error instanceof InvalidDocumentException) {
        await this.logConsultation(phone, undefined, 'INVALID');
        await this.send(
          phone,
          'O documento enviado é inválido. Envie um CPF ou CNPJ válido, ou digite "0" para recomeçar.',
        );
        return;
      }
      throw error;
    }

    const client: Client | null = await this.clientRepo.findOne(
      {
        documentNumber: document.toString(),
        isActive: true,
      },
      { populate: ['headquarters'] },
    );

    if (!client) {
      await this.logConsultation(phone, document.toString(), 'NOT_FOUND');
      await this.send(phone, DOCUMENT_NOT_FOUND_MESSAGE);
      return;
    }

    if (!Phone.matches(phone, client.phone)) {
      this.logger.warn(`${OWNERSHIP_NOT_VERIFIED_LOG_HINT} (phone: ${phone})`);
      await this.logConsultation(phone, document.toString(), 'DENIED');
      await this.send(phone, DOCUMENT_NOT_FOUND_MESSAGE);
      return;
    }

    await this.logConsultation(phone, document.toString(), 'GRANTED');

    session.setDocumentNumber(document.toString());
    session.setCurrentStep('WAITING_AMOUNT');
    await this.em.persist(session).flush();

    const company: string = client.headquarters?.name ?? client.name;

    await this.send(
      phone,
      `Olá, ${client.name} da empresa ${company}. Seu limite pré-aprovado é de ${this.formatBrl(PRE_APPROVED_LIMIT)}. Qual valor você gostaria de solicitar? (ou digite "0" para cancelar)`,
    );
  }

  private async handleAmount(
    session: BotSession,
    phone: string,
    message: string,
    externalId?: string,
  ): Promise<void> {
    let money: Money;
    try {
      money = this.parseAmount(message);
    } catch (error) {
      if (error instanceof InvalidMoneyException) {
        if (this.looksLikeDocument(message)) {
          await this.send(
            phone,
            'A etapa de documento já foi concluída. Agora envie o valor do crédito que você quer, ou digite "0" para recomeçar.',
          );
          return;
        }

        await this.send(
          phone,
          'O valor enviado é inválido. Envie um valor monetário válido, por exemplo 2500 ou 12.500,00, ou digite "0" para recomeçar.',
        );
        return;
      }
      throw error;
    }

    if (!session.documentNumber) {
      await this.send(phone, 'Sua sessão está sem documento. Recomece, por favor.');
      return;
    }

    const client: Client | null = await this.clientRepo.findOne({
      documentNumber: session.documentNumber,
      isActive: true,
    });
    if (!client) {
      await this.send(phone, 'Cliente não encontrado. Recomece, por favor.');
      return;
    }

    if (!Phone.matches(phone, client.phone)) {
      this.logger.warn(`${OWNERSHIP_NOT_VERIFIED_LOG_HINT} (phone: ${phone})`);
      await this.logConsultation(phone, session.documentNumber, 'DENIED');
      await this.resetSession(phone);
      await this.send(phone, DOCUMENT_NOT_FOUND_MESSAGE);
      return;
    }

    if (externalId) {
      const existing: CreditProposal | null = await this.em.findOne(CreditProposal, {
        externalKey: externalId,
      });
      if (existing) {
        this.logger.log(`Duplicate proposal attempt for externId ${externalId} — skipped`);
        return;
      }
    }

    const product: Product | null = await this.productRepo.findOne({ isActive: true });
    if (!product) {
      await this.send(
        phone,
        'Nenhum produto está disponível no momento. Tente novamente mais tarde.',
      );
      return;
    }

    const proposal: CreditProposal = CreditProposal.create({
      client,
      product,
      requestedAmount: money,
      status: 'PENDING',
      externalKey: externalId,
    });

    try {
      await this.em.persist(proposal);
      await this.em.remove(session);
      await this.em.flush();
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        this.logger.log(`Duplicate proposal for externId ${externalId} — rolled back`);
        return;
      }
      throw error;
    }

    await this.send(
      phone,
      `Sua proposta de ${this.formatBrl(money.toString())} foi criada com sucesso. Seu pedido está em análise.`,
    );
  }

  private async resetSession(phone: string): Promise<void> {
    const session: BotSession | null = await this.sessionRepo.findOne({ phone });
    if (!session) return;

    session.reset();
    await this.em.persist(session).flush();
  }

  private async logConsultation(
    phone: string,
    documentNumber: string | undefined,
    outcome: ConsultationOutcome,
  ): Promise<void> {
    try {
      const log: ConsultationLog = ConsultationLog.create({ phone, documentNumber, outcome });
      await this.consultationLogRepo.persist(log).flush();
    } catch (error) {
      this.logger.error(
        `Failed to persist consultation log (phone: ${phone}, outcome: ${outcome})`,
        (error as Error).stack,
      );
    }
  }

  private async send(phone: string, text: string): Promise<void> {
    await this.whatsappProvider.sendMessage(phone, text);
  }

  private isCancelCommand(message: string): boolean {
    const normalized: string = message.trim().toLowerCase();
    return (
      normalized === '0' ||
      normalized === 'sair' ||
      normalized === 'cancelar' ||
      normalized === 'reiniciar' ||
      normalized === 'menu'
    );
  }

  private looksLikeDocument(message: string): boolean {
    const digits: string = message.replace(/\D/g, '');
    return digits.length === 11 || digits.length === 14;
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

  private isUniqueViolation(error: unknown): boolean {
    const code: string | undefined = (error as { code?: string })?.code;
    return code === '23505';
  }

  private formatBrl(value: string): string {
    const [integers, decimals] = value.split('.');
    const grouped: string = integers.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `R$ ${grouped},${decimals ?? '00'}`;
  }
}
