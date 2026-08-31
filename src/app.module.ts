import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import mikroOrmConfig from './mikro-orm.config';
import { ClientsModule } from './modules/clients/clients.module';
import { OperatorsModule } from './modules/operators/operators.module';
import { ProductsModule } from './modules/products/products.module';
import { ProposalsModule } from './modules/proposals/proposals.module';
import { SuppliersModule } from './modules/suppliers/suppliers.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';
import { WhatsappModule } from './modules/whatsapp/whatsapp.module';

@Module({
  imports: [
    MikroOrmModule.forRoot({ ...mikroOrmConfig, autoLoadEntities: true }),
    ClientsModule,
    SuppliersModule,
    ProposalsModule,
    ProductsModule,
    OperatorsModule,
    WebhooksModule,
    WhatsappModule,
  ],
})
export class AppModule {}
