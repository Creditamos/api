import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ADMIN_AUTH_KEY } from '../metadata/admin-auth.metadata';
import { IS_PUBLIC_KEY } from '../metadata/public.metadata';
import { ROLES_KEY } from '../metadata/roles.metadata';
import { constantTimeEquals } from '../utils/constant-time.util';

/**
 * Guard de identidade máquina→API (`x-api-key`).
 *
 * Rotas `@IsPublic()` seguem sem credencial; rotas `@AdminAuth()`/`@Roles()`
 * são decididas pelo SessionGuard (a API key sozinha não autentica um
 * administrador — o BFF a injeta em todo request do browser).
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  private static readonly HEADER: string = 'x-api-key';

  public constructor(private readonly reflector: Reflector) {}

  public canActivate(context: ExecutionContext): boolean {
    const handler = context.getHandler();
    const controller = context.getClass();

    const isPublic: boolean =
      this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [handler, controller]) === true;

    if (isPublic) {
      return true;
    }

    const requiresAdminSession: boolean =
      this.reflector.getAllAndOverride<boolean>(ADMIN_AUTH_KEY, [handler, controller]) === true ||
      (this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [handler, controller])?.length ?? 0) >
        0;

    if (requiresAdminSession) {
      return true;
    }

    const request: Request = context.switchToHttp().getRequest<Request>();
    const expected: string | undefined = process.env.API_KEY;

    if (!expected) {
      throw new HttpException('API key is not configured', HttpStatus.INTERNAL_SERVER_ERROR);
    }

    const provided: string | undefined = request.header(ApiKeyGuard.HEADER);

    if (!constantTimeEquals(provided, expected)) {
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }

    return true;
  }
}
