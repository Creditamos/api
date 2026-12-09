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
import { loadSessionConfig } from '../../modules/auth/auth.config';
import { AuthService, SessionValidation } from '../../modules/auth/services/auth.service';
import { IS_PUBLIC_KEY } from '../metadata/public.metadata';
import { ADMIN_AUTH_KEY, SCOPES_KEY } from '../metadata/scopes.metadata';
import { isOriginAllowed } from '../utils/is-origin-allowed.util';
import { readCookie } from '../utils/read-cookie.util';

const UNSAFE_METHODS: ReadonlySet<string> = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

@Injectable()
export class SessionGuard implements CanActivate {
  private readonly logger: Logger = new Logger(SessionGuard.name);
  private readonly config = loadSessionConfig();

  public constructor(
    private readonly reflector: Reflector,
    private readonly authService: AuthService,
  ) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    const handler: Function = context.getHandler();
    const controller = context.getClass();

    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [handler, controller])) {
      return true;
    }

    const scopes: string[] =
      this.reflector.getAllAndOverride<string[]>(SCOPES_KEY, [handler, controller]) ?? [];

    const requiresAdminSession: boolean =
      this.reflector.getAllAndOverride<boolean>(ADMIN_AUTH_KEY, [handler, controller]) === true ||
      scopes.length > 0;

    const request: Request = context.switchToHttp().getRequest<Request>();
    const token: string | undefined = readCookie(request.headers.cookie, this.config.cookieName);

    if (!token) {
      if (requiresAdminSession) {
        throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
      }

      return true;
    }

    const validation: SessionValidation = await this.authService.validateSession(token);

    if (!validation.ok) {
      this.logger.warn(
        `session_rejected reason=${validation.reason} method=${request.method} url=${request.url}`,
      );
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }

    this.assertOriginAllowed(request);

    if (scopes.length > 0 && !scopes.some((scope) => validation.scopes.has(scope))) {
      this.logger.warn(
        `scope_denied user_id=${validation.user.id} required=${scopes.join('|')} scopes=${[...validation.scopes].join('|')}`,
      );
      throw new HttpException('Você não tem permissão para esta ação.', HttpStatus.FORBIDDEN);
    }

    request.user = validation.user;
    request.userScopes = validation.scopes;
    request.sessionId = validation.session.id;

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
