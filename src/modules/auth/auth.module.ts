import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { AuthController } from './controllers/auth.controller';
import { Role } from './entities/role.entity';
import { RoleScope } from './entities/role-scope.entity';
import { Scope } from './entities/scope.entity';
import { Session } from './entities/session.entity';
import { User } from './entities/user.entity';
import { UserRole } from './entities/user-role.entity';
import { AuthService } from './services/auth.service';
import { SessionCleanupService } from './services/session-cleanup.service';

/**
 * Autenticação do painel (sessão opaca em cookie HttpOnly).
 *
 * O SessionGuard é registrado globalmente no AppModule (após Throttler e
 * ApiKeyGuard) para ordem determinística de execução.
 */
@Module({
  imports: [
    MikroOrmModule.forFeature([User, Session, Role, Scope, UserRole, RoleScope]),
    StorageModule,
  ],
  controllers: [AuthController],
  providers: [AuthService, SessionCleanupService],
  exports: [AuthService],
})
export class AuthModule {}
