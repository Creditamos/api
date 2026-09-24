import { Controller, Get } from '@nestjs/common';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import { RolesService } from '../services/roles.service';

@AdminAuth()
@Controller('scopes')
export class ScopesController {
  public constructor(private readonly rolesService: RolesService) {}

  @Get()
  public list() {
    return this.rolesService.listScopes();
  }
}
