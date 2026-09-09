import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { CompanySupplier } from './entities/company-supplier.entity';
import { Supplier } from './supplier.entity';
import { SupplierClass } from './entities/supplier-class.entity';
import { SupplierSubclass } from './entities/supplier-subclass.entity';

@Module({
  imports: [
    MikroOrmModule.forFeature([Supplier, SupplierClass, SupplierSubclass, CompanySupplier]),
  ],
})
export class SuppliersModule {}
