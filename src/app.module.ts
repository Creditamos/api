import { MikroOrmModule } from '@mikro-orm/nestjs';
import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ApiKeyGuard } from './common/guards/api-key.guard';
import mikroOrmConfig from './mikro-orm.config';
import { ClientsModule } from './modules/clients/clients.module';
import { OperatorsModule } from './modules/operators/operators.module';
import { ProductsModule } from './modules/products/products.module';
import { ProposalsModule } from './modules/proposals/proposals.module';
import { QueueModule } from './modules/queue/queue.module';
import { SuppliersModule } from './modules/suppliers/suppliers.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';
import { WhatsappModule } from './modules/whatsapp/whatsapp.module';

@Module({
  imports: [
    MikroOrmModule.forRoot({ ...mikroOrmConfig, autoLoadEntities: true }),
    BullModule.forRoot({
      connection: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
      },
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 60,
      },
    ]),
    ClientsModule,
    SuppliersModule,
    ProposalsModule,
    ProductsModule,
    OperatorsModule,
    WebhooksModule,
    WhatsappModule,
    QueueModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ApiKeyGuard,
    },
  ],
})
export class AppModule {}
