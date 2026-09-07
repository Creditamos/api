import { Body, Controller, Get, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AdminAuth } from '../../common/decorators/admin-auth.decorator';
import { IsPublic } from '../../common/decorators/public.decorator';
import type { AdminPublicProfile, AdminUser } from './admin-user.entity';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';

const LOGIN_RATE_LIMIT = { default: { limit: 5, ttl: 60_000 } };

function clientIp(request: Request): string | undefined {
  const header: string | string[] | undefined = request.headers['x-forwarded-for'];
  const forwarded: string | undefined = Array.isArray(header) ? header[0] : header;

  if (forwarded && forwarded.length > 0) {
    return forwarded.split(',')[0]?.trim();
  }

  return request.socket?.remoteAddress;
}

function userAgent(request: Request): string | undefined {
  const header: string | string[] | undefined = request.headers['user-agent'];
  return Array.isArray(header) ? header[0] : header;
}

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
  ): Promise<AdminPublicProfile> {
    const { token, admin } = await this.authService.login(dto, {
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

    return admin;
  }

  @AdminAuth()
  @Get('me')
  public me(@Req() request: Request): AdminPublicProfile {
    const admin: AdminUser = request.admin as AdminUser;
    return admin.toPublic();
  }

  @AdminAuth()
  @Post('logout')
  public async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ success: true }> {
    await this.authService.logout(request.adminSessionId as string, request.admin?.id as string);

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
