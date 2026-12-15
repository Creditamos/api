import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { BankRoutingModule } from '../bank-routing/bank-routing.module';
import { BotFlowModule } from '../bot-flow/bot-flow.module';
import { ClientsModule } from '../clients/clients.module';
import { Client } from '../clients/entities/client.entity';
import { Operator } from '../operators/entities/operator.entity';
import { OperatorsModule } from '../operators/operators.module';
import { Product } from '../products/entities/product.entity';
import { StorageModule } from '../storage/storage.module';
import { CompanySupplier } from '../suppliers/entities/company-supplier.entity';
import { Supplier } from '../suppliers/supplier.entity';
import { AcceptanceController } from './controllers/acceptance.controller';
import { DashboardController } from './controllers/dashboard.controller';
import { FnaiController } from './controllers/fnai.controller';
import { OperatorAcceptanceController } from './controllers/operator-acceptance.controller';
import { PartnerAcceptanceController } from './controllers/partner-acceptance.controller';
import { ProposalsController } from './controllers/proposals.controller';
import { CreditProposal } from './entities/credit-proposal.entity';
import { OperatorTermAcceptance } from './entities/operator-term-acceptance.entity';
import { ProposalBankAttempt } from './entities/proposal-bank-attempt.entity';
import { ProposalEvent } from './entities/proposal-event.entity';
import { AcceptanceService } from './services/acceptance.service';
import { CreditOfferService } from './services/credit-offer.service';
import { EvidenceService } from './services/evidence.service';
import { FnaiService } from './services/fnai.service';
import { OperatorAcceptanceService } from './services/operator-acceptance.service';
import { OperatorAssignmentService } from './services/operator-assignment.service';
import { PartnerAcceptanceService } from './services/partner-acceptance.service';
import { ProposalsService } from './services/proposals.service';

@Module({
  imports: [
    MikroOrmModule.forFeature([
      CreditProposal,
      ProposalEvent,
      ProposalBankAttempt,
      OperatorTermAcceptance,
      Client,
      Product,
      Operator,
      CompanySupplier,
      Supplier,
    ]),
    OperatorsModule,
    BankRoutingModule,
    BotFlowModule,
    ClientsModule,
    StorageModule,
  ],
  controllers: [
    ProposalsController,
    AcceptanceController,
    PartnerAcceptanceController,
    OperatorAcceptanceController,
    FnaiController,
    DashboardController,
  ],
  providers: [
    ProposalsService,
    CreditOfferService,
    AcceptanceService,
    FnaiService,
    PartnerAcceptanceService,
    OperatorAcceptanceService,
    OperatorAssignmentService,
    EvidenceService,
  ],
  exports: [ProposalsService, CreditOfferService],
})
export class ProposalsModule {}
