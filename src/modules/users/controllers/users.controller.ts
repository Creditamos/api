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
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import { Scope } from '../../../common/decorators/scope.decorator';
import { CreateUserDto, InviteUserDto, UpdateUserDto } from '../dto/user.dto';
import { UsersService } from '../services/users.service';

@AdminAuth()
@Controller('users')
export class UsersController {
  public constructor(private readonly usersService: UsersService) {}

  @Get()
  @Scope('users:read')
  public findAll() {
    return this.usersService.findAll();
  }

  @Get(':id')
  @Scope('users:read')
  public async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const user = await this.usersService.findOne(id);
    if (!user) {
      throw new HttpException('User not found', HttpStatus.NOT_FOUND);
    }
    return user;
  }

  @Post()
  @Scope('users:create')
  public create(@Body() createUserDto: CreateUserDto) {
    return this.usersService.create(createUserDto);
  }

  /** P29: convida por e-mail; a pessoa define a própria senha. */
  @Post('invite')
  @Scope('users:create')
  public invite(@Body() inviteUserDto: InviteUserDto) {
    return this.usersService.invite(inviteUserDto);
  }

  /** Gera um link novo e reenvia o convite (o link anterior deixa de valer). */
  @Post(':id/invite')
  @Scope('users:create')
  public async resendInvite(@Param('id', ParseUUIDPipe) id: string) {
    const result = await this.usersService.resendInvite(id);
    if (!result) {
      throw new HttpException('User not found', HttpStatus.NOT_FOUND);
    }
    return result;
  }

  @Put(':id')
  @Scope('users:update')
  public async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateUserDto: UpdateUserDto,
    @Req() req: Request,
  ) {
    const user = await this.usersService.update(id, updateUserDto, req.user?.id);
    if (!user) {
      throw new HttpException('User not found', HttpStatus.NOT_FOUND);
    }
    return user;
  }

  @Delete(':id')
  @Scope('users:delete')
  public async deactivate(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    const success = await this.usersService.deactivate(id, req.user?.id);
    if (!success) {
      throw new HttpException('User not found', HttpStatus.NOT_FOUND);
    }
    return { message: 'User deactivated successfully' };
  }
}
