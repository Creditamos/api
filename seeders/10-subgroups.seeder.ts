import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';

/**
 * Seeds a tabela `client_subgroups` (1 seeder = 1 tabela).
 *
 * O catálogo de subgrupos ainda não foi definido pelo domínio, então nenhum
 * dado é criado aqui. Quando o catálogo for definido, os subgrupos devem ser
 * inseridos neste seeder (idempotente por code UNIQUE). Nenhuma outra tabela
 * é criada neste arquivo.
 */
export default class SubgroupsSeeder implements Seeder<EntityManager> {
  public readonly name = 'subgroups';

  public async run(_ctx: SeedContext<EntityManager>): Promise<void> {
    console.log('[seed] client_subgroups: catálogo ainda não definido — nada a criar.');
  }
}
