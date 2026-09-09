import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { Supplier } from '../suppliers/supplier.entity';
import { ProductsController } from './controllers/products.controller';
import { Product } from './entities/product.entity';
import { ProductClass } from './entities/product-class.entity';
import { ProductSubclass } from './entities/product-subclass.entity';
import { ProductsService } from './services/products.service';

@Module({
  imports: [
    MikroOrmModule.forFeature([Product, ProductClass, ProductSubclass, Supplier]),
  ],
  controllers: [ProductsController],
  providers: [ProductsService],
  exports: [ProductsService],
})
export class ProductsModule {}
