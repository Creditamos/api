import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { BotFlowService } from '../bot-flow/services/bot-flow.service';
import type { InboundMedia } from '../whatsapp/adapters/evolution-payload.adapter';
import { MESSAGE_PROCESSING_QUEUE } from './queue.constants';

interface ProcessCommandJob {
  phone: string;
  message: string;
  externalId?: string;
  media?: InboundMedia;
}

/**
 * BullMQ worker that hands the clean inbound message over to the state machine.
 *
 * The job id is the WhatsApp message id (external id), so webhook retries are
 * deduplicated by BullMQ itself. All conversation logic — session state,
 * transactions, replies — lives in BotFlowService.
 */
@Processor(MESSAGE_PROCESSING_QUEUE)
export class MessageProcessor extends WorkerHost {
  private readonly logger: Logger = new Logger(MessageProcessor.name);

  public constructor(private readonly botFlowService: BotFlowService) {
    super();
  }

  public async process(job: Job<ProcessCommandJob>): Promise<void> {
    const { phone, message, media } = job.data;

    this.logger.log(`Processing message from ${phone} (job: ${job.id})`);

    try {
      await this.botFlowService.handleMessage(phone, message, media);
    } catch (error: unknown) {
      this.logger.error(
        `Failed to process message from ${phone} (job: ${job.id}, attempt: ${job.attemptsMade + 1})`,
        (error as Error).stack,
      );
      throw error;
    }
  }
}
