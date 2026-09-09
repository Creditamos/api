import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';

/**
 * Seeds a tabela `client_groups` (1 seeder = 1 tabela).
 *
 * O catálogo de grupos ainda não foi definido pelo domínio, então nenhum dado
 * é criado aqui. Quando o catálogo for definido, os grupos devem ser
 * inseridos neste seeder (idempotente por code UNIQUE). Nenhuma outra tabela
 * é criada neste arquivo.
 */
export default class GroupsSeeder implements Seeder<EntityManager> {
  public readonly name = 'groups';

  public async run(_ctx: SeedContext<EntityManager>): Promise<void> {
    console.log('[seed] client_groups: catálogo ainda não definido — nada a criar.');
  }
}
