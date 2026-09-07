import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { AdminSession } from './admin-session.entity';
import { AdminSessionCleanupService } from './admin-session-cleanup.service';
import { AdminUser } from './admin-user.entity';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

/**
 * Autenticação administrativa (sessão opaca em cookie HttpOnly).
 *
 * O SessionGuard é registrado globalmente no AppModule (após Throttler e
 * ApiKeyGuard) para ordem determinística de execução.
 */
@Module({
  imports: [MikroOrmModule.forFeature([AdminUser, AdminSession])],
  controllers: [AuthController],
  providers: [AuthService, AdminSessionCleanupService],
  exports: [AuthService],
})
export class AuthModule {}
