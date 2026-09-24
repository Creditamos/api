import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { SuppliersController } from './controllers/suppliers.controller';
import { CompanySupplier } from './entities/company-supplier.entity';
import { SupplierClass } from './entities/supplier-class.entity';
import { SupplierSubclass } from './entities/supplier-subclass.entity';
import { SuppliersService } from './services/suppliers.service';
import { Supplier } from './supplier.entity';

@Module({
  imports: [
    MikroOrmModule.forFeature([Supplier, SupplierClass, SupplierSubclass, CompanySupplier]),
  ],
  controllers: [SuppliersController],
  providers: [SuppliersService],
  exports: [SuppliersService],
})
export class SuppliersModule {}
