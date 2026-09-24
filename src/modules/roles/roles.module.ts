import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { Role } from '../auth/entities/role.entity';
import { RoleScope } from '../auth/entities/role-scope.entity';
import { Scope } from '../auth/entities/scope.entity';
import { UserRole } from '../auth/entities/user-role.entity';
import { RolesController } from './controllers/roles.controller';
import { ScopesController } from './controllers/scopes.controller';
import { RolesService } from './services/roles.service';

@Module({
  imports: [MikroOrmModule.forFeature([Role, RoleScope, Scope, UserRole])],
  controllers: [RolesController, ScopesController],
  providers: [RolesService],
  exports: [RolesService],
})
export class RolesModule {}
