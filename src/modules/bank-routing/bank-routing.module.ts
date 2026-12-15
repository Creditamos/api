import { Module } from '@nestjs/common';
import { OperatorsModule } from '../operators/operators.module';
import { BankRoutingService } from './bank-routing.service';

/** F17: envio da proposta aos bancos da linha, um por vez. Usado pelo bot e pelo painel. */
@Module({
  imports: [OperatorsModule],
  providers: [BankRoutingService],
  exports: [BankRoutingService],
})
export class BankRoutingModule {}
