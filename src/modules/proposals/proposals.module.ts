import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { CreditProposal } from '../../entities/credit-proposal.entity';
import { Client } from '../../entities/client.entity';
import { Product } from '../../entities/product.entity';
import { Operator } from '../../entities/operator.entity';
import { ProposalsController } from './proposals.controller';
import { ProposalsService } from './proposals.service';

@Module({
  imports: [MikroOrmModule.forFeature([CreditProposal, Client, Product, Operator])],
  controllers: [ProposalsController],
  providers: [ProposalsService],
  exports: [ProposalsService],
})
export class ProposalsModule {}
