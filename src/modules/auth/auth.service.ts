import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { AdminSession } from './admin-session.entity';
import { type AdminPublicProfile, AdminUser } from './admin-user.entity';
import { loadSessionConfig, type SessionConfig } from './auth.config';
import type { LoginDto } from './dto/login.dto';
import { generateSessionToken, hashSessionToken } from './session-token.util';

const GENERIC_CREDENTIALS_ERROR = 'Credenciais inválidas.';

export interface SessionRequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

export type SessionValidation =
  | { ok: true; session: AdminSession; admin: AdminUser }
  | {
      ok: false;
      reason: 'not_found' | 'expired' | 'revoked' | 'inactive_admin';
    };

export interface LoginResult {
  token: string;
  expiresAt: Date;
  admin: AdminPublicProfile;
}

/**
 * Autenticação administrativa da plataforma: login com Argon2id (nativo do
 * Bun), sessões opacas com hash SHA-256 em banco e resposta genérica para
 * falhas (sem enumeração de usuários).
 */
@Injectable()
export class AuthService {
  private readonly logger: Logger = new Logger(AuthService.name);
  private readonly config: SessionConfig = loadSessionConfig();
  private dummyHash: Promise<string> | undefined;

  public constructor(private readonly em: EntityManager) {}

  public get sessionConfig(): SessionConfig {
    return this.config;
  }

  public async login(dto: LoginDto, meta: SessionRequestMeta): Promise<LoginResult> {
    const email: string = dto.email.trim().toLowerCase();
    const admin: AdminUser | null = await this.em.findOne(AdminUser, { email });

    if (!admin) {
      // Dummy verification: equaliza o tempo de resposta entre email
      // inexistente e senha incorreta.
      await this.dummyVerify(dto.password);
      this.logger.warn(`login_failure admin_id=unknown ip=${meta.ipAddress ?? 'unknown'}`);
      throw new UnauthorizedException(GENERIC_CREDENTIALS_ERROR);
    }

    const passwordMatches: boolean = await Bun.password.verify(dto.password, admin.passwordHash);

    if (!passwordMatches || !admin.isActive) {
      this.logger.warn(`login_failure admin_id=${admin.id} ip=${meta.ipAddress ?? 'unknown'}`);
      throw new UnauthorizedException(GENERIC_CREDENTIALS_ERROR);
    }

    const token: string = generateSessionToken();
    const expiresAt: Date = new Date(Date.now() + this.config.ttlSeconds * 1000);

    const session: AdminSession = AdminSession.create({
      admin,
      tokenHash: hashSessionToken(token),
      expiresAt,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    admin.lastLoginAt = new Date();

    this.em.persist(session);
    await this.em.flush();

    this.logger.log(
      `login_success admin_id=${admin.id} session_id=${session.id} ip=${meta.ipAddress ?? 'unknown'}`,
    );

    return { token, expiresAt, admin: admin.toPublic() };
  }

  public async validateSession(token: string): Promise<SessionValidation> {
    const tokenHash: string = hashSessionToken(token);
    const session: AdminSession | null = await this.em.findOne(
      AdminSession,
      { tokenHash },
      { populate: ['admin'] },
    );

    if (!session) {
      return { ok: false, reason: 'not_found' };
    }

    if (session.isRevoked) {
      return { ok: false, reason: 'revoked' };
    }

    if (session.isExpired) {
      return { ok: false, reason: 'expired' };
    }

    if (!session.admin.isActive) {
      return { ok: false, reason: 'inactive_admin' };
    }

    return { ok: true, session, admin: session.admin };
  }

  public async logout(sessionId: string, adminId: string): Promise<void> {
    const session: AdminSession | null = await this.em.findOne(AdminSession, {
      id: sessionId,
    });

    if (session && !session.isRevoked) {
      session.revoke();
      await this.em.flush();
    }

    this.logger.log(`logout admin_id=${adminId} session_id=${sessionId}`);
  }

  private async dummyVerify(password: string): Promise<void> {
    this.dummyHash ??= Bun.password.hash(`dummy-${generateSessionToken()}`, {
      algorithm: 'argon2id',
    });

    await Bun.password.verify(password, await this.dummyHash);
  }
}
