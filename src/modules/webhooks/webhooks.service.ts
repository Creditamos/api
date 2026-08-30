import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { BotSession } from '../../entities/bot-session.entity';
import { Client } from '../../entities/client.entity';
import { CreditProposal } from '../../entities/credit-proposal.entity';
import { Product } from '../../entities/product.entity';
import { Document } from '../../value-objects/document.vo';
import { Money } from '../../value-objects/money.vo';
import { InvalidDocumentException } from '../../errors/invalid-document.exception';
import { InvalidMoneyException } from '../../errors/invalid-money.exception';
import { WhatsappProvider } from './providers/whatsapp.provider';
import type { WebhookPayloadDto, WebhookResponse } from './dto/webhook-payload.dto';

const PRE_APPROVED_LIMIT: string = '10000.00';

@Injectable()
export class WebhooksService {
  public constructor(
    @InjectRepository(BotSession) private readonly sessionRepo: EntityRepository<BotSession>,
    @InjectRepository(Client) private readonly clientRepo: EntityRepository<Client>,
    @InjectRepository(Product) private readonly productRepo: EntityRepository<Product>,
    private readonly em: EntityManager,
    private readonly whatsappProvider: WhatsappProvider,
  ) {}

  public async processWebhook(payload: WebhookPayloadDto): Promise<WebhookResponse> {
    let session: BotSession | null = await this.sessionRepo.findOne({ phone: payload.phone });

    if (!session || session.isExpired()) {
      if (session) await this.em.remove(session).flush();
      session = BotSession.create({ phone: payload.phone });
      await this.em.persist(session).flush();

      return this.respond(
        payload.phone,
        'Welcome to Creditamos. Please send your CPF or CNPJ.',
        { phone: session.phone, step: session.currentStep },
      );
    }

    switch (session.currentStep) {
      case 'IDLE':
        return this.handleDocument(session, payload.phone, payload.message);
      case 'WAITING_DOCUMENT':
        return this.handleDocument(session, payload.phone, payload.message);
      case 'WAITING_AMOUNT':
        return this.handleAmount(session, payload.phone, payload.message);
      default:
        return this.respond(
          payload.phone,
          'Unexpected conversation state. Please start over.',
        );
    }
  }

  private async handleDocument(
    session: BotSession,
    phone: string,
    message: string,
  ): Promise<WebhookResponse> {
    let document: Document;
    try {
      document = Document.create(message);
    } catch (error) {
      if (error instanceof InvalidDocumentException) {
        return this.respond(
          phone,
          'The document you sent is invalid. Please send a valid CPF or CNPJ.',
        );
      }
      throw error;
    }

    const client: Client | null = await this.clientRepo.findOne({
      documentNumber: document.toString(),
      isActive: true,
    });

    if (!client) {
      return this.respond(
        phone,
        'No client was found for the document you sent. Please try again.',
      );
    }

    session.setDocumentNumber(document.toString());
    session.setCurrentStep('WAITING_AMOUNT');
    await this.em.persist(session).flush();

    return this.respond(
      phone,
      `Hello ${client.name}. Your pre-approved limit is R$ ${PRE_APPROVED_LIMIT}. How much would you like to request?`,
      {
        clientId: client.id,
        clientName: client.name,
        preApprovedLimit: PRE_APPROVED_LIMIT,
        step: session.currentStep,
      },
    );
  }

  private async handleAmount(
    session: BotSession,
    phone: string,
    message: string,
  ): Promise<WebhookResponse> {
    let money: Money;
    try {
      money = this.parseAmount(message);
    } catch (error) {
      if (error instanceof InvalidMoneyException) {
        return this.respond(
          phone,
          'The amount you sent is invalid. Please send a valid monetary value.',
        );
      }
      throw error;
    }

    if (!session.documentNumber) {
      return this.respond(
        phone,
        'Your session is missing a document. Please start over.',
      );
    }

    const client: Client | null = await this.clientRepo.findOne({
      documentNumber: session.documentNumber,
      isActive: true,
    });
    if (!client) {
      return this.respond(phone, 'No client was found. Please start over.');
    }

    const product: Product | null = await this.productRepo.findOne({ isActive: true });
    if (!product) {
      return this.respond(
        phone,
        'No product is currently available. Please try again later.',
      );
    }

    const proposal: CreditProposal = CreditProposal.create({
      client,
      product,
      requestedAmount: money,
      status: 'PENDING',
    });

    await this.em.persist(proposal);
    await this.em.remove(session);
    await this.em.flush();

    return this.respond(
      phone,
      `Your proposal for R$ ${money.toString()} was created successfully. Your request is now under review.`,
      { proposalId: proposal.id, status: proposal.status },
    );
  }

  private async respond(
    phone: string,
    message: string,
    data?: Record<string, unknown>,
  ): Promise<WebhookResponse> {
    await this.whatsappProvider.sendMessage(phone, message);
    return { message, ...(data ? { data } : {}) };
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
}
