import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import { CreateRoleDto, UpdateRoleDto } from '../dto/role.dto';
import { RolesService } from '../services/roles.service';

@AdminAuth()
@Controller('roles')
export class RolesController {
  public constructor(private readonly rolesService: RolesService) {}

  @Get()
  public findAll() {
    return this.rolesService.findAll();
  }

  @Get(':id')
  public async findOne(@Param('id') id: string) {
    const role = await this.rolesService.findOne(id);
    if (!role) {
      throw new HttpException('Role not found', HttpStatus.NOT_FOUND);
    }
    return role;
  }

  @Post()
  public create(@Body() createRoleDto: CreateRoleDto) {
    return this.rolesService.create(createRoleDto);
  }

  @Put(':id')
  public async update(@Param('id') id: string, @Body() updateRoleDto: UpdateRoleDto) {
    const role = await this.rolesService.update(id, updateRoleDto);
    if (!role) {
      throw new HttpException('Role not found', HttpStatus.NOT_FOUND);
    }
    return role;
  }

  @Delete(':id')
  public async deactivate(@Param('id') id: string) {
    const success = await this.rolesService.deactivate(id);
    if (!success) {
      throw new HttpException('Role not found', HttpStatus.NOT_FOUND);
    }
    return { message: 'Role deactivated successfully' };
  }
}
