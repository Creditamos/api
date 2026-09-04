import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { MESSAGE_PROCESSING_QUEUE } from './queue.constants';

export interface EnqueuedMessage {
  phone: string;
  message: string;
  externalId?: string;
}

@Injectable()
export class MessageQueueService {
  private readonly logger: Logger = new Logger(MessageQueueService.name);

  public constructor(
    @InjectQueue(MESSAGE_PROCESSING_QUEUE)
    private readonly messageQueue: Queue<EnqueuedMessage>,
  ) {}

  public async addMessage(message: EnqueuedMessage): Promise<void> {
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
