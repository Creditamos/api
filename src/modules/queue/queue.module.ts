import { MikroOrmModule } from '@mikro-orm/nestjs';
import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { Client } from '../clients/client.entity';
import { Product } from '../products/product.entity';
import { CreditProposal } from '../proposals/credit-proposal.entity';
import { BotSession } from '../whatsapp/bot-session.entity';
import { ConsultationLog } from '../whatsapp/consultation-log.entity';
import { WhatsappProvider } from '../whatsapp/providers/whatsapp.provider';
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
    MikroOrmModule.forFeature([BotSession, ConsultationLog, Client, Product, CreditProposal]),
  ],
  providers: [
    MessageQueueService,
    MessageProcessor,
    SessionCleanupService,
    ConsultationLogCleanupService,
    PhoneRateLimiterService,
    WhatsappProvider,
  ],
  exports: [MessageQueueService],
})
export class QueueModule {}
