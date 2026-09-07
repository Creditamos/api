import { MikroOrmModule } from '@mikro-orm/nestjs';
import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { BotSession } from '../bot-flow/bot-session.entity';
import { BotFlowModule } from '../bot-flow/bot-flow.module';
import { Client } from '../clients/client.entity';
import { CreditProposal } from '../proposals/credit-proposal.entity';
import { ConsultationLog } from '../whatsapp/consultation-log.entity';
import { ConsultationLogCleanupService } from './consultation-log-cleanup.service';
import { MessageProcessor } from './message.processor';
import { MessageQueueService } from './message-queue.service';
import { PhoneRateLimiterService } from './phone-rate-limiter.service';
import { MESSAGE_PROCESSING_QUEUE, SESSION_CLEANUP_QUEUE } from './queue.constants';
import { SessionCleanupService } from './session-cleanup.service';

@Module({
  imports: [
    BullModule.registerQueue({ name: MESSAGE_PROCESSING_QUEUE }),
    BullModule.registerQueue({ name: SESSION_CLEANUP_QUEUE }),
    MikroOrmModule.forFeature([BotSession, ConsultationLog, Client, CreditProposal]),
    BotFlowModule,
  ],
  providers: [
    MessageQueueService,
    MessageProcessor,
    SessionCleanupService,
    ConsultationLogCleanupService,
    PhoneRateLimiterService,
  ],
  exports: [MessageQueueService],
})
export class QueueModule {}
