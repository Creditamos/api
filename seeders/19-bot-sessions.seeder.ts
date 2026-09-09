import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import { BotSession } from '../src/modules/bot-flow/entities/bot-session.entity';

const DEV_SESSION_PHONE: string = '5511988880000';

function isDevelopmentEnvironment(): boolean {
  const environment: string | undefined = process.env.NODE_ENV;

  return (
    environment === undefined ||
    environment === 'development' ||
    environment === 'test' ||
    environment === 'local'
  );
}

/**
 * Seeds a tabela `bot_sessions` (1 seeder = 1 tabela).
 *
 * Bot sessions são estado de runtime criado durante a conversa do WhatsApp.
 * Este seeder cria apenas um placeholder de DESENVOLVIMENTO (sessão IDLE com
 * phone fixo). Nunca roda fora de ambiente de desenvolvimento.
 *
 * Idempotente: verifica a unique phone antes de persistir.
 */
export default class BotSessionsSeeder implements Seeder<EntityManager> {
  public readonly name = 'bot-sessions';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    if (!isDevelopmentEnvironment()) {
      console.log('[seed] bot-sessions: placeholder apenas em desenvolvimento — pulado.');
      return;
    }

    const em = ctx.em;

    if (await em.findOne(BotSession, { phone: DEV_SESSION_PHONE })) {
      console.log('[seed] bot_session de desenvolvimento já existente.');
      return;
    }

    em.persist(BotSession.create({ phone: DEV_SESSION_PHONE, currentStep: 'IDLE' }));
    await em.flush();

    console.log(`[seed] bot_session de desenvolvimento criada (${DEV_SESSION_PHONE})`);
  }
}
