import { MikroORM } from '@mikro-orm/core';
import config from '../src/mikro-orm.config';
import { BotSession } from '../src/modules/bot-flow/entities/bot-session.entity';

async function run() {
  const orm = await MikroORM.init(config);
  try {
    const session = await orm.em.findOne(BotSession, { phone: '5519988257631' });
    if (session) {
      await orm.em.removeAndFlush(session);
      console.log('✅ Fluxo apagado com sucesso para o telefone 5519988257631');
    } else {
      console.log('ℹ️ Nenhum fluxo ativo encontrado para este telefone.');
    }
  } catch (error) {
    console.error('Erro ao tentar apagar:', error);
  } finally {
    await orm.close();
  }
}

run();
