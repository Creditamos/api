import type { User } from '../../modules/auth/entities/user.entity';

declare global {
  namespace Express {
    interface Request {
      /** Usuário do painel carregado pelo SessionGuard (rotas @AdminAuth()/@Scope()). */
      user?: User;
      /** Scopes do usuário (agregados das roles) validados pelo SessionGuard. */
      userScopes?: Set<string>;
      /** Id da sessão validada pelo SessionGuard. */
      sessionId?: string;
    }
  }
}
