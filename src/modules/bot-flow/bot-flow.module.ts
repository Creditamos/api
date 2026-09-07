import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { Client } from '../clients/client.entity';
import { CreditProposal } from '../proposals/credit-proposal.entity';
import { ProposalsModule } from '../proposals/proposals.module';
import { ConsultationLog } from '../whatsapp/consultation-log.entity';
import { WhatsappProvider } from '../whatsapp/providers/whatsapp.provider';
import { BotFlowService } from './bot-flow.service';
import { BotSession } from './bot-session.entity';

/**
 * Isolated state-machine module for the WhatsApp conversational flow.
 *
 * It sits below the queue and whatsapp modules in the dependency graph, so both
 * can consume the flow service (and the Evolution API provider) without cycles.
 */
@Module({
  imports: [
    MikroOrmModule.forFeature([BotSession, Client, ConsultationLog, CreditProposal]),
    ProposalsModule,
  ],
  providers: [BotFlowService, WhatsappProvider],
  exports: [BotFlowService, WhatsappProvider],
})
export class BotFlowModule {}
