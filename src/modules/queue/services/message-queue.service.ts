import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { RATE_LIMIT_MESSAGE } from '../../bot-flow/messages/bot-messages';
import type { InboundMedia } from '../../whatsapp/adapters/evolution-payload.adapter';
import { WhatsappProvider } from '../../whatsapp/providers/whatsapp.provider';
import { MESSAGE_PROCESSING_QUEUE } from '../queue.constants';
import { PhoneRateLimiterService } from './phone-rate-limiter.service';

export interface EnqueuedMessage {
  phone: string;
  message: string;
  externalId?: string;
  /** F52: foto ou PDF; o bot decide se o passo aceita arquivo. */
  media?: InboundMedia;
}

@Injectable()
export class MessageQueueService {
  private readonly logger: Logger = new Logger(MessageQueueService.name);

  public constructor(
    @InjectQueue(MESSAGE_PROCESSING_QUEUE)
    private readonly messageQueue: Queue<EnqueuedMessage>,
    private readonly rateLimiter: PhoneRateLimiterService,
    private readonly whatsappProvider: WhatsappProvider,
  ) {}

  public async addMessage(message: EnqueuedMessage): Promise<void> {
    if (!(await this.rateLimiter.isAllowed(message.phone))) {
      this.logger.warn(`Rate limit exceeded for phone ${message.phone}`);
      await this.whatsappProvider.sendMessage(message.phone, RATE_LIMIT_MESSAGE);
      return;
    }

    const jobId: string | undefined = message.externalId;

    try {
      await this.messageQueue.add('process', message, {
        jobId,
        removeOnComplete: true,
        removeOnFail: 100,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
      });
    } catch (error: unknown) {
      if (error instanceof Error) {
        this.logger.error(`Failed to enqueue message from ${message.phone}`, error.stack);
      } else {
        this.logger.error(`Failed to enqueue message from ${message.phone}`, String(error));
      }
    }
  }
}
