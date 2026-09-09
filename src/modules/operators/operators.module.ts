import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { Supplier } from '../suppliers/supplier.entity';
import { OperatorsController } from './controllers/operators.controller';
import { Operator } from './entities/operator.entity';
import { OperatorsService } from './services/operators.service';

@Module({
  imports: [MikroOrmModule.forFeature([Operator, Supplier])],
  controllers: [OperatorsController],
  providers: [OperatorsService],
  exports: [OperatorsService],
})
export class OperatorsModule {}
