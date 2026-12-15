import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { BankPortalModule } from '../bank-portal/bank-portal.module';
import { BotFlowModule } from '../bot-flow/bot-flow.module';
import { ClientsModule } from '../clients/clients.module';
import { Client } from '../clients/entities/client.entity';
import { Operator } from '../operators/entities/operator.entity';
import { Product } from '../products/entities/product.entity';
import { StorageModule } from '../storage/storage.module';
import { CompanySupplier } from '../suppliers/entities/company-supplier.entity';
import { Supplier } from '../suppliers/supplier.entity';
import { AcceptanceController } from './controllers/acceptance.controller';
import { DashboardController } from './controllers/dashboard.controller';
import { FnaiController } from './controllers/fnai.controller';
import { PartnerAcceptanceController } from './controllers/partner-acceptance.controller';
import { ProposalsController } from './controllers/proposals.controller';
import { CreditProposal } from './entities/credit-proposal.entity';
import { ProposalEvent } from './entities/proposal-event.entity';
import { AcceptanceService } from './services/acceptance.service';
import { CreditOfferService } from './services/credit-offer.service';
import { FnaiService } from './services/fnai.service';
import { PartnerAcceptanceService } from './services/partner-acceptance.service';
import { PortalSubmissionService } from './services/portal-submission.service';
import { PortalSubmissionScheduler } from './services/portal-submission-scheduler.service';
import { ProposalsService } from './services/proposals.service';

@Module({
  imports: [
    MikroOrmModule.forFeature([
      CreditProposal,
      ProposalEvent,
      Client,
      Product,
      Operator,
      CompanySupplier,
      Supplier,
    ]),
    BankPortalModule,
    BotFlowModule,
    ClientsModule,
    StorageModule,
  ],
  controllers: [
    ProposalsController,
    AcceptanceController,
    PartnerAcceptanceController,
    FnaiController,
    DashboardController,
  ],
  providers: [
    ProposalsService,
    CreditOfferService,
    AcceptanceService,
    FnaiService,
    PartnerAcceptanceService,
    PortalSubmissionService,
    PortalSubmissionScheduler,
  ],
  exports: [ProposalsService, CreditOfferService],
})
export class ProposalsModule {}
