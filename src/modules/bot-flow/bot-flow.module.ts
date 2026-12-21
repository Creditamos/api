import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { BankRoutingModule } from '../bank-routing/bank-routing.module';
import { Client } from '../clients/entities/client.entity';
import { ClientClass } from '../clients/entities/client-class.entity';
import { Operator } from '../operators/entities/operator.entity';
import { CreditProposal } from '../proposals/entities/credit-proposal.entity';
import { ProposalEvent } from '../proposals/entities/proposal-event.entity';
import { StorageModule } from '../storage/storage.module';
import { ConsultationLog } from '../whatsapp/entities/consultation-log.entity';
import { WhatsappProvider } from '../whatsapp/providers/whatsapp.provider';
import { BotMessage } from './entities/bot-message.entity';
import { BotSession } from './entities/bot-session.entity';
import { PartnerTermAcceptance } from './entities/partner-term-acceptance.entity';
import { BotFlowService } from './services/bot-flow.service';
import { CnpjLookupService } from './services/cnpj-lookup.service';

/**
 * Isolated state-machine module for the WhatsApp conversational flow.
 *
 * It sits below the queue and whatsapp modules in the dependency graph, so both
 * can consume the flow service (and the Evolution API provider) without cycles.
 *
 * The Operator entity is registered here because the flow authenticates
 * regional operators and hands them the decision queue over WhatsApp.
 */
@Module({
  imports: [
    MikroOrmModule.forFeature([
      BotSession,
      BotMessage,
      PartnerTermAcceptance,
      Client,
      ClientClass,
      Operator,
      CreditProposal,
      ProposalEvent,
      ConsultationLog,
    ]),
    BankRoutingModule,
    StorageModule,
  ],
  providers: [
    BotFlowService,
    WhatsappProvider,
    // Fábrica: o construtor tem parâmetros opcionais (fetch e URL) só para os testes.
    { provide: CnpjLookupService, useFactory: () => new CnpjLookupService() },
  ],
  exports: [BotFlowService, WhatsappProvider],
})
export class BotFlowModule {}
