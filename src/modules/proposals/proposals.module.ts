import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { Client } from '../clients/entities/client.entity';
import { Operator } from '../operators/entities/operator.entity';
import { Product } from '../products/entities/product.entity';
import { CompanySupplier } from '../suppliers/entities/company-supplier.entity';
import { Supplier } from '../suppliers/supplier.entity';
import { ProposalsController } from './controllers/proposals.controller';
import { CreditProposal } from './entities/credit-proposal.entity';
import { CreditOfferService } from './services/credit-offer.service';
import { ProposalsService } from './services/proposals.service';

@Module({
  imports: [
    MikroOrmModule.forFeature([
      CreditProposal,
      Client,
      Product,
      Operator,
      CompanySupplier,
      Supplier,
    ]),
  ],
  controllers: [ProposalsController],
  providers: [ProposalsService, CreditOfferService],
  exports: [ProposalsService, CreditOfferService],
})
export class ProposalsModule {}
