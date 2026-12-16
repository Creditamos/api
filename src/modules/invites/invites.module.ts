import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { ClientsModule } from '../clients/clients.module';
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
    MikroOrmModule.forFeature([PartnerInviteLink, PartnerInviteEvent, Lead]),
    ClientsModule,
  ],
  controllers: [PartnerInvitesController, InvitesController, LeadApprovalController],
  providers: [InvitesService],
  exports: [InvitesService],
})
export class InvitesModule {}
