import { Controller, Get } from '@nestjs/common';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import { Scope } from '../../../common/decorators/scope.decorator';
import { RolesService } from '../services/roles.service';

@AdminAuth()
@Controller('scopes')
export class ScopesController {
  public constructor(private readonly rolesService: RolesService) {}

  @Get()
  @Scope('roles:read')
  public list() {
    return this.rolesService.listScopes();
  }
}
