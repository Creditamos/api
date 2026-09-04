import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { Client } from '../clients/client.entity';
import { Product } from '../products/product.entity';
import { CreditProposal } from '../proposals/credit-proposal.entity';
import { BotSession } from '../whatsapp/bot-session.entity';
import { WebhookAuthGuard } from './guards/webhook-auth.guard';
import { WhatsappProvider } from './providers/whatsapp.provider';
import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';

@Module({
  imports: [MikroOrmModule.forFeature([BotSession, Client, CreditProposal, Product])],
  controllers: [WebhooksController],
  providers: [WebhooksService, WebhookAuthGuard, WhatsappProvider],
  exports: [WebhooksService, WhatsappProvider],
})
export class WebhooksModule {}
