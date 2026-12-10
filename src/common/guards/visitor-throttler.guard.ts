import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * P46: conta as tentativas por visitante, não pela conexão.
 *
 * - `req.ip` já é o IP real do visitante: `main.ts` liga o `trust proxy`
 *   para os proxies da rede interna (painel, Caddy/Traefik).
 * - No login, a chave é IP + e-mail: errar a senha de uma conta não
 *   bloqueia as outras pessoas que entram do mesmo lugar.
 */
@Injectable()
export class VisitorThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: Record<string, unknown>): Promise<string> {
    const ip: string = (req.ip as string | undefined) ?? 'unknown';
    const url: string = (req.originalUrl as string | undefined) ?? '';
    const body = req.body as { email?: unknown } | undefined;

    if (url.split('?')[0]?.endsWith('/auth/login') && typeof body?.email === 'string') {
      return Promise.resolve(`${ip}:${body.email.trim().toLowerCase()}`);
    }

    return Promise.resolve(ip);
  }
}
