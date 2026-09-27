import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import { Session } from '../src/modules/auth/entities/session.entity';
import { User } from '../src/modules/auth/entities/user.entity';
import { hashSessionToken } from '../src/modules/auth/session-token.util';

const DEFAULT_SEED_EMAIL: string = 'admin@creditamos.com.br';
const DEV_SESSION_TOKEN: string = 'cred-seed-dev-admin-session';

function isDevelopmentEnvironment(): boolean {
  const environment: string | undefined = process.env.NODE_ENV;

  return (
    environment === undefined ||
    environment === 'development' ||
    environment === 'test' ||
    environment === 'local'
  );
}

function parseTtlHours(raw: string | undefined): number {
  const parsed: number = Number.parseInt(raw ?? '', 10);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : 8;
}

/**
 * Seeds a tabela `sessions` (1 seeder = 1 tabela).
 *
 * Sessions são estado de runtime criado no login. Este seeder cria apenas um
 * placeholder de DESENVOLVIMENTO com token determinístico (que permite logar
 * no painel local). Nunca roda fora de ambiente de desenvolvimento.
 *
 * Idempotente: verifica a unique token_hash antes de persistir.
 */
export default class SessionsSeeder implements Seeder<EntityManager> {
  public readonly name = 'sessions';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    if (!isDevelopmentEnvironment()) {
      console.log('[seed] sessions: placeholder apenas em desenvolvimento — pulado.');
      return;
    }

    const em = ctx.em;
    const email: string = (process.env.ADMIN_SEED_EMAIL ?? DEFAULT_SEED_EMAIL).trim().toLowerCase();
    const user: User = await em.findOneOrFail(User, { email });

    const tokenHash: string = hashSessionToken(DEV_SESSION_TOKEN);

    if (await em.findOne(Session, { tokenHash })) {
      console.log('[seed] sessão de desenvolvimento já existente.');
      return;
    }

    em.persist(
      Session.create({
        user,
        tokenHash,
        expiresAt: new Date(Date.now() + parseTtlHours(process.env.SESSION_TTL_HOURS) * 3_600_000),
      }),
    );
    await em.flush();

    console.log(`[seed] sessão de desenvolvimento criada para ${email}`);
  }
}
