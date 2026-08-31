import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { Supplier } from './supplier.entity';

@Module({
  imports: [MikroOrmModule.forFeature([Supplier])],
})
export class SuppliersModule {}
