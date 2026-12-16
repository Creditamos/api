import { MikroOrmModule } from '@mikro-orm/nestjs';
import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { ApiKeyGuard } from './common/guards/api-key.guard';
import { SessionGuard } from './common/guards/session.guard';
import { VisitorThrottlerGuard } from './common/guards/visitor-throttler.guard';
import mikroOrmConfig from './mikro-orm.config';
import { AuthModule } from './modules/auth/auth.module';
import { ClientsModule } from './modules/clients/clients.module';
import { HealthModule } from './modules/health/health.module';
import { InvitesModule } from './modules/invites/invites.module';
import { LeadsModule } from './modules/leads/leads.module';
import { OperatorsModule } from './modules/operators/operators.module';
import { ProductsModule } from './modules/products/products.module';
import { ProposalsModule } from './modules/proposals/proposals.module';
import { QueueModule } from './modules/queue/queue.module';
import { RolesModule } from './modules/roles/roles.module';
import { SuppliersModule } from './modules/suppliers/suppliers.module';
import { UsersModule } from './modules/users/users.module';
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
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60000, limit: 60 }],
      errorMessage: 'Muitas tentativas em pouco tempo. Aguarde um minuto e tente de novo.',
    }),
    AuthModule,
    HealthModule,
    LeadsModule,
    ClientsModule,
    InvitesModule,
    SuppliersModule,
    ProposalsModule,
    ProductsModule,
    OperatorsModule,
    RolesModule,
    UsersModule,
    WhatsappModule,
    QueueModule,
  ],
  providers: [
    // Ordem determinística: rate limit → identidade máquina → sessão admin
    {
      provide: APP_GUARD,
      useClass: VisitorThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ApiKeyGuard,
    },
    {
      provide: APP_GUARD,
      useClass: SessionGuard,
    },
  ],
})
export class AppModule {}
