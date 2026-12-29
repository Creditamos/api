import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { BotFlowModule } from '../bot-flow/bot-flow.module';
import { ClientsModule } from '../clients/clients.module';
import { ClientSubclass } from '../clients/entities/client-subclass.entity';
import { Lead } from '../leads/lead.entity';
import {
  InvitesController,
  LeadApprovalController,
  PartnerInvitesController,
} from './controllers/invites.controller';
import { PartnerInviteEvent } from './entities/partner-invite-event.entity';
import { PartnerInviteLink } from './entities/partner-invite-link.entity';
import { InvitesService } from './services/invites.service';

@Module({
  imports: [
    MikroOrmModule.forFeature([PartnerInviteLink, PartnerInviteEvent, Lead, ClientSubclass]),
    ClientsModule,
    BotFlowModule,
  ],
  controllers: [PartnerInvitesController, InvitesController, LeadApprovalController],
  providers: [InvitesService],
  exports: [InvitesService],
})
export class InvitesModule {}
