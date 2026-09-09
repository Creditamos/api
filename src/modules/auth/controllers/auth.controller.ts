import { Body, Controller, Get, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import { IsPublic } from '../../../common/decorators/public.decorator';
import { LoginDto } from '../dto/login.dto';
import { User, type UserPublicProfile } from '../entities/user.entity';
import { AuthService } from '../services/auth.service';
import { clientIp } from '../utils/client-ip.util';
import { userAgent } from '../utils/user-agent.util';

const LOGIN_RATE_LIMIT = { default: { limit: 5, ttl: 60_000 } };

@Controller('auth')
export class AuthController {
  public constructor(private readonly authService: AuthService) {}

  /**
   * Login administrativo. Rate limited por IP; resposta genérica em falhas
   * (tratada no service). O token de sessão vai apenas no cookie HttpOnly.
   */
  @IsPublic()
  @Throttle(LOGIN_RATE_LIMIT)
  @Post('login')
  public async login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<UserPublicProfile> {
    const { token, user } = await this.authService.login(dto, {
      ipAddress: clientIp(request),
      userAgent: userAgent(request),
    });

    const { cookieName, ttlSeconds, secure } = this.authService.sessionConfig;

    response.cookie(cookieName, token, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/',
      maxAge: ttlSeconds * 1000,
    });

    return user;
  }

  @AdminAuth()
  @Get('me')
  public me(@Req() request: Request): Promise<UserPublicProfile> {
    const user: User = request.user as User;
    return Promise.resolve(user.toPublic());
  }

  @AdminAuth()
  @Post('logout')
  public async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ success: true }> {
    await this.authService.logout(request.sessionId as string, request.user?.id as string);

    const { cookieName, secure } = this.authService.sessionConfig;

    response.clearCookie(cookieName, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/',
    });

    return { success: true };
  }
}
