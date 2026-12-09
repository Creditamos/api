import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import { IsPublic } from '../../../common/decorators/public.decorator';
import {
  AVATAR_MAX_FILE_SIZE,
  StorageService,
  type UploadedKycFile,
} from '../../storage/storage.service';
import { LoginDto } from '../dto/login.dto';
import { User, type UserPublicProfile } from '../entities/user.entity';
import { AuthService } from '../services/auth.service';
import { clientIp } from '../utils/client-ip.util';
import { userAgent } from '../utils/user-agent.util';

const LOGIN_RATE_LIMIT = { default: { limit: 5, ttl: 60_000 } };

@Controller('auth')
export class AuthController {
  public constructor(
    private readonly authService: AuthService,
    private readonly storageService: StorageService,
  ) {}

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
    return Promise.resolve(user.toPublic(request.userScopes));
  }

  /** Troca a foto do usuário logado. Campo `file` (JPG, PNG ou WEBP, máx. 2 MB). */
  @AdminAuth()
  @Post('me/avatar')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: AVATAR_MAX_FILE_SIZE, files: 1 } }),
  )
  public async uploadAvatar(
    @Req() request: Request,
    @UploadedFile() file?: UploadedKycFile,
  ): Promise<UserPublicProfile> {
    if (!file) throw new BadRequestException('Send the image in the `file` field');
    const user: User = request.user as User;
    const previousUrl: string | null | undefined = user.avatarUrl;
    const stored = await this.storageService.saveAvatar(file, user.id);
    const profile: UserPublicProfile = await this.authService.setAvatar(user.id, stored.url);
    // P34: a foto anterior só sai depois que a nova já está gravada no usuário.
    if (previousUrl && previousUrl !== stored.url) {
      await this.storageService.deleteAvatar(previousUrl, user.id);
    }
    return profile;
  }

  /** Remove a foto do usuário logado (a Top Bar volta a mostrar as iniciais). */
  @AdminAuth()
  @Delete('me/avatar')
  public async removeAvatar(@Req() request: Request): Promise<UserPublicProfile> {
    const user: User = request.user as User;
    const previousUrl: string | null | undefined = user.avatarUrl;
    const profile: UserPublicProfile = await this.authService.setAvatar(user.id, null);
    if (previousUrl) await this.storageService.deleteAvatar(previousUrl, user.id);
    return profile;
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
