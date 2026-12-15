import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { Product } from '../products/entities/product.entity';
import { Supplier } from '../suppliers/supplier.entity';
import { OperatorsController } from './controllers/operators.controller';
import { Operator } from './entities/operator.entity';
import { OperatorAreaCode } from './entities/operator-area-code.entity';
import { OperatorProduct } from './entities/operator-product.entity';
import { OperatorRoutingService } from './services/operator-routing.service';
import { OperatorsService } from './services/operators.service';

@Module({
  imports: [
    MikroOrmModule.forFeature([Operator, Supplier, Product, OperatorProduct, OperatorAreaCode]),
  ],
  controllers: [OperatorsController],
  providers: [OperatorsService, OperatorRoutingService],
  exports: [OperatorsService, OperatorRoutingService],
})
export class OperatorsModule {}
