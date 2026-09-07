import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AdminRole } from '../../modules/auth/admin-user.entity';
import { loadSessionConfig } from '../../modules/auth/auth.config';
import { AuthService } from '../../modules/auth/auth.service';
import { ADMIN_AUTH_KEY } from '../metadata/admin-auth.metadata';
import { IS_PUBLIC_KEY } from '../metadata/public.metadata';
import { ROLES_KEY } from '../metadata/roles.metadata';
import { readCookie } from '../utils/read-cookie.util';

const UNSAFE_METHODS: ReadonlySet<string> = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function isSameSite(origin: URL, allowed: URL): boolean {
  return origin.protocol === allowed.protocol && origin.hostname === allowed.hostname;
}

function isOriginAllowed(origin: string, allowedOrigins: string[]): boolean {
  let parsed: URL;

  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  return allowedOrigins.some((allowed) => {
    try {
      return isSameSite(parsed, new URL(allowed));
    } catch {
      return false;
    }
  });
}

/**
 * Guard global de sessão administrativa.
 *
 * Contrato:
 *  - `@IsPublic()`                  → liberado (webhook/login/health cuidam de si)
 *  - `@AdminAuth()` / `@Roles(...)` → exige cookie de sessão válido; API key
 *    sozinha NÃO autentica (o BFF injeta a key para todo request do browser)
 *  - demais rotas                   → máquina: ApiKeyGuard já exigiu x-api-key;
 *    se um cookie de sessão for apresentado, ele precisa ser válido
 *
 * Sessão válida → carrega o administrador em `request.admin`.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  private readonly logger: Logger = new Logger(SessionGuard.name);
  private readonly config = loadSessionConfig();

  public constructor(
    private readonly reflector: Reflector,
    private readonly authService: AuthService,
  ) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    const handler = context.getHandler();
    const controller = context.getClass();

    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [handler, controller])) {
      return true;
    }

    const roles: AdminRole[] =
      this.reflector.getAllAndOverride<AdminRole[]>(ROLES_KEY, [handler, controller]) ?? [];

    const requiresAdminSession: boolean =
      this.reflector.getAllAndOverride<boolean>(ADMIN_AUTH_KEY, [handler, controller]) === true ||
      roles.length > 0;

    const request: Request = context.switchToHttp().getRequest<Request>();
    const token: string | undefined = readCookie(request.headers.cookie, this.config.cookieName);

    if (!token) {
      if (requiresAdminSession) {
        throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
      }

      // Requisição máquina: o ApiKeyGuard já validou x-api-key.
      return true;
    }

    const validation = await this.authService.validateSession(token);

    if (!validation.ok) {
      this.logger.warn(
        `session_rejected reason=${validation.reason} method=${request.method} url=${request.url}`,
      );
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }

    this.assertOriginAllowed(request);

    if (roles.length > 0 && !roles.includes(validation.admin.role)) {
      this.logger.warn(
        `role_denied admin_id=${validation.admin.id} required=${roles.join('|')} role=${validation.admin.role}`,
      );
      throw new HttpException('Forbidden', HttpStatus.FORBIDDEN);
    }

    request.admin = validation.admin;
    request.adminSessionId = validation.session.id;

    return true;
  }

  /**
   * CSRF — defense in depth: para métodos não idempotentes com sessão válida,
   * valida o header Origin quando ele existe e há origens configuradas.
   * (SameSite=Lax já bloqueia cookies cross-site em POST.)
   */
  private assertOriginAllowed(request: Request): void {
    if (!UNSAFE_METHODS.has(request.method) || this.config.allowedOrigins.length === 0) {
      return;
    }

    const header: string | string[] | undefined = request.headers.origin;
    const origin: string | undefined = Array.isArray(header) ? header[0] : header;

    if (origin === undefined) {
      return;
    }

    if (!isOriginAllowed(origin, this.config.allowedOrigins)) {
      this.logger.warn(`origin_rejected origin=${origin} method=${request.method}`);
      throw new HttpException('Forbidden', HttpStatus.FORBIDDEN);
    }
  }
}
