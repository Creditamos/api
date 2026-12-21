import { MikroOrmModule } from '@mikro-orm/nestjs';
import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { BotFlowModule } from '../bot-flow/bot-flow.module';
import { BotSession } from '../bot-flow/entities/bot-session.entity';
import { Client } from '../clients/entities/client.entity';
import { CreditProposal } from '../proposals/entities/credit-proposal.entity';
import { StorageModule } from '../storage/storage.module';
import { ConsultationLog } from '../whatsapp/entities/consultation-log.entity';
import { MessageProcessor } from './message.processor';
import { MESSAGE_PROCESSING_QUEUE, SESSION_CLEANUP_QUEUE } from './queue.constants';
import { ConsultationLogCleanupService } from './services/consultation-log-cleanup.service';
import { MessageQueueService } from './services/message-queue.service';
import { PhoneRateLimiterService } from './services/phone-rate-limiter.service';
import { SessionCleanupService } from './services/session-cleanup.service';

@Module({
  imports: [
    BullModule.registerQueue({ name: MESSAGE_PROCESSING_QUEUE }),
    BullModule.registerQueue({ name: SESSION_CLEANUP_QUEUE }),
    MikroOrmModule.forFeature([BotSession, ConsultationLog, Client, CreditProposal]),
    BotFlowModule,
    StorageModule,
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
