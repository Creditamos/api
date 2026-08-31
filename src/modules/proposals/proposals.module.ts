import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { Client } from '../clients/client.entity';
import { Operator } from '../operators/operator.entity';
import { Product } from '../products/product.entity';
import { CreditProposal } from './credit-proposal.entity';
import { ProposalsController } from './proposals.controller';
import { ProposalsService } from './proposals.service';

@Module({
  imports: [MikroOrmModule.forFeature([CreditProposal, Client, Product, Operator])],
  controllers: [ProposalsController],
  providers: [ProposalsService],
  exports: [ProposalsService],
})
export class ProposalsModule {}
