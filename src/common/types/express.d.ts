import type { AdminUser } from '../../modules/auth/admin-user.entity';

declare global {
  namespace Express {
    interface Request {
      /** Administrador carregado pelo SessionGuard (rotas @AdminAuth()). */
      admin?: AdminUser;
      /** Id da sessão administrativa validada pelo SessionGuard. */
      adminSessionId?: string;
    }
  }
}
