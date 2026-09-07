import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { Client } from '../clients/client.entity';
import { Operator } from '../operators/operator.entity';
import { Product } from '../products/product.entity';
import { CompanySupplier } from '../suppliers/company-supplier.entity';
import { Supplier } from '../suppliers/supplier.entity';
import { CreditOfferService } from './credit-offer.service';
import { CreditProposal } from './credit-proposal.entity';
import { ProposalsController } from './proposals.controller';
import { ProposalsService } from './proposals.service';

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
