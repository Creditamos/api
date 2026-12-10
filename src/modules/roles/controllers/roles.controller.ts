import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import { Scope } from '../../../common/decorators/scope.decorator';
import { CreateRoleDto, UpdateRoleDto } from '../dto/role.dto';
import { RolesService } from '../services/roles.service';

@AdminAuth()
@Controller('roles')
export class RolesController {
  public constructor(private readonly rolesService: RolesService) {}

  @Get()
  @Scope('roles:read', 'users:read')
  public findAll() {
    return this.rolesService.findAll();
  }

  @Get(':id')
  @Scope('roles:read')
  public async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const role = await this.rolesService.findOne(id);
    if (!role) {
      throw new HttpException('Role not found', HttpStatus.NOT_FOUND);
    }
    return role;
  }

  @Post()
  @Scope('roles:create')
  public create(@Body() createRoleDto: CreateRoleDto) {
    return this.rolesService.create(createRoleDto);
  }

  @Put(':id')
  @Scope('roles:update')
  public async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateRoleDto: UpdateRoleDto,
  ) {
    const role = await this.rolesService.update(id, updateRoleDto);
    if (!role) {
      throw new HttpException('Role not found', HttpStatus.NOT_FOUND);
    }
    return role;
  }

  @Delete(':id')
  @Scope('roles:delete')
  public async deactivate(@Param('id', ParseUUIDPipe) id: string) {
    const success = await this.rolesService.deactivate(id);
    if (!success) {
      throw new HttpException('Role not found', HttpStatus.NOT_FOUND);
    }
    return { message: 'Role deactivated successfully' };
  }
}
