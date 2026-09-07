import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { CompanySupplier } from './company-supplier.entity';
import { Supplier } from './supplier.entity';

@Module({
  imports: [MikroOrmModule.forFeature([Supplier, CompanySupplier])],
})
export class SuppliersModule {}
