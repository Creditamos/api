import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { BotSession } from '../../entities/bot-session.entity';
import { Client } from '../../entities/client.entity';
import { CreditProposal } from '../../entities/credit-proposal.entity';
import { Product } from '../../entities/product.entity';
import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';
import { WebhookAuthGuard } from './guards/webhook-auth.guard';
import { WhatsappProvider } from './providers/whatsapp.provider';

@Module({
  imports: [MikroOrmModule.forFeature([BotSession, Client, CreditProposal, Product])],
  controllers: [WebhooksController],
  providers: [WebhooksService, WebhookAuthGuard, WhatsappProvider],
})
export class WebhooksModule {}
