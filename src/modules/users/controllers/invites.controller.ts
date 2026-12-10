import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsPublic } from '../../../common/decorators/public.decorator';
import { AcceptInviteDto } from '../dto/user.dto';
import { UsersService } from '../services/users.service';

/** Mesmo limite do login: o token é longo, mas a rota é pública. */
const INVITE_RATE_LIMIT = { default: { limit: 10, ttl: 60_000 } };

/**
 * Rotas públicas do convite (P29), usadas pela tela /convite/[token] do painel.
 * Não exigem sessão (a pessoa ainda não tem senha), só a API key do BFF.
 */
@Controller('invites')
export class InvitesController {
  public constructor(private readonly usersService: UsersService) {}

  @IsPublic()
  @Throttle(INVITE_RATE_LIMIT)
  @Get(':token')
  public preview(@Param('token') token: string) {
    return this.usersService.previewInvite(token);
  }

  @IsPublic()
  @Throttle(INVITE_RATE_LIMIT)
  @Post('accept')
  @HttpCode(HttpStatus.OK)
  public accept(@Body() dto: AcceptInviteDto) {
    return this.usersService.acceptInvite(dto);
  }
}
