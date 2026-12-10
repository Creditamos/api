import { EntityManager } from '@mikro-orm/postgresql';
import { ForbiddenException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { loadSessionConfig, type SessionConfig } from '../auth.config';
import type { LoginDto } from '../dto/login.dto';
import { RoleScope } from '../entities/role-scope.entity';
import { Session } from '../entities/session.entity';
import { User, type UserPublicProfile } from '../entities/user.entity';
import { UserRole } from '../entities/user-role.entity';
import { generateSessionToken, hashSessionToken } from '../session-token.util';

const GENERIC_CREDENTIALS_ERROR = 'Credenciais inválidas.';
const NO_ACCESS_ERROR = 'Seu usuário não tem um perfil de acesso ativo. Fale com um administrador.';

export interface SessionRequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

export type SessionValidation =
  | { ok: true; session: Session; user: User; scopes: Set<string> }
  | {
      ok: false;
      reason: 'not_found' | 'expired' | 'revoked' | 'inactive_user';
    };

export interface LoginResult {
  token: string;
  expiresAt: Date;
  user: UserPublicProfile;
}

/**
 * Autenticação do painel da plataforma: login com Argon2id (nativo do Bun),
 * sessões opacas com hash SHA-256 em banco e resposta genérica para falhas
 * (sem enumeração de usuários). A autorização é derivada dos scopes
 * agregados pelas roles do usuário.
 */
@Injectable()
export class AuthService {
  private readonly logger: Logger = new Logger(AuthService.name);
  private readonly config: SessionConfig = loadSessionConfig();
  private dummyHash: Promise<string> | undefined;

  public constructor(private readonly em: EntityManager) {}

  /** Troca (ou remove, com `null`) a foto do usuário logado. */
  public async setAvatar(userId: string, avatarUrl: string | null): Promise<UserPublicProfile> {
    const user: User = await this.em.findOneOrFail(
      User,
      { id: userId },
      { populate: ['userRoles', 'userRoles.role'] },
    );
    user.avatarUrl = avatarUrl;
    await this.em.flush();
    return user.toPublic(await this.loadUserScopes(user.id));
  }

  public get sessionConfig(): SessionConfig {
    return this.config;
  }

  public async login(dto: LoginDto, meta: SessionRequestMeta): Promise<LoginResult> {
    const email: string = dto.email.trim().toLowerCase();
    const user: User | null = await this.em.findOne(
      User,
      { email },
      { populate: ['userRoles', 'userRoles.role'] },
    );

    if (!user) {
      await this.dummyVerify(dto.password);
      this.logger.warn(`login_failure user_id=unknown ip=${meta.ipAddress ?? 'unknown'}`);
      throw new UnauthorizedException(GENERIC_CREDENTIALS_ERROR);
    }

    // P29: convite ainda não aceito não tem senha — responde como credencial errada.
    if (!user.passwordHash) {
      await this.dummyVerify(dto.password);
      this.logger.warn(`login_failure user_id=${user.id} reason=invite_pending`);
      throw new UnauthorizedException(GENERIC_CREDENTIALS_ERROR);
    }

    const passwordMatches: boolean = await Bun.password.verify(dto.password, user.passwordHash);

    if (!passwordMatches || !user.isActive) {
      this.logger.warn(`login_failure user_id=${user.id} ip=${meta.ipAddress ?? 'unknown'}`);
      throw new UnauthorizedException(GENERIC_CREDENTIALS_ERROR);
    }

    // P41: sem nenhuma permissão o usuário não teria o que fazer no painel.
    const scopes: Set<string> = await this.loadUserScopes(user.id);
    if (scopes.size === 0) {
      this.logger.warn(
        `login_denied_no_scopes user_id=${user.id} ip=${meta.ipAddress ?? 'unknown'}`,
      );
      throw new ForbiddenException(NO_ACCESS_ERROR);
    }

    const token: string = generateSessionToken();
    const expiresAt: Date = new Date(Date.now() + this.config.ttlSeconds * 1000);

    const session: Session = Session.create({
      user,
      tokenHash: hashSessionToken(token),
      expiresAt,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    user.lastLoginAt = new Date();

    this.em.persist(session);
    await this.em.flush();

    this.logger.log(
      `login_success user_id=${user.id} session_id=${session.id} ip=${meta.ipAddress ?? 'unknown'}`,
    );

    return { token, expiresAt, user: user.toPublic(scopes) };
  }

  public async validateSession(token: string): Promise<SessionValidation> {
    const tokenHash: string = hashSessionToken(token);
    const session: Session | null = await this.em.findOne(
      Session,
      { tokenHash },
      { populate: ['user', 'user.userRoles.role'] },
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

    if (!session.user.isActive) {
      return { ok: false, reason: 'inactive_user' };
    }

    const scopes: Set<string> = await this.loadUserScopes(session.user.id);

    return { ok: true, session, user: session.user, scopes };
  }

  public async logout(sessionId: string, userId: string): Promise<void> {
    const session: Session | null = await this.em.findOne(Session, {
      id: sessionId,
    });

    if (session && !session.isRevoked) {
      session.revoke();
      await this.em.flush();
    }

    this.logger.log(`logout user_id=${userId} session_id=${sessionId}`);
  }

  /**
   * Agrega os scopes do usuário: `user_roles` → `role_scopes` → `scopes`.
   */
  public async loadUserScopes(userId: string): Promise<Set<string>> {
    const userRoles: UserRole[] = await this.em.find(
      UserRole,
      { user: { id: userId } },
      { populate: ['role'] },
    );

    const activeRoles: UserRole[] = userRoles.filter(
      (userRole) => userRole.role.isActive !== false,
    );

    const roleIds: string[] = [...new Set(activeRoles.map((userRole) => userRole.role.id))];

    if (roleIds.length === 0) {
      return new Set<string>();
    }

    const roleScopes: RoleScope[] = await this.em.find(
      RoleScope,
      { role: { id: { $in: roleIds } } },
      { populate: ['scope'] },
    );

    return new Set(roleScopes.map((roleScope) => roleScope.scope.name));
  }

  private async dummyVerify(password: string): Promise<void> {
    this.dummyHash ??= Bun.password.hash(`dummy-${generateSessionToken()}`, {
      algorithm: 'argon2id',
    });

    await Bun.password.verify(password, await this.dummyHash);
  }
}
