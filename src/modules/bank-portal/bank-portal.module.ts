import { Module } from '@nestjs/common';
import { BANK_PORTAL_CLIENT } from './providers/bank-portal.interface';
import { FakeBankPortalClient } from './providers/fake-bank-portal.client';

@Module({
  providers: [{ provide: BANK_PORTAL_CLIENT, useClass: FakeBankPortalClient }],
  exports: [BANK_PORTAL_CLIENT],
})
export class BankPortalModule {}
