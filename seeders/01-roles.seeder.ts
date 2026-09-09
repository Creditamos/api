import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import { Role } from '../src/modules/auth/entities/role.entity';

interface RoleCatalogItem {
  name: string;
  description: string;
}

const ROLE_CATALOG: readonly RoleCatalogItem[] = [
  { name: 'SUPER_ADMIN', description: 'Acesso total ao painel da plataforma' },
  { name: 'ADMIN', description: 'Acesso administrativo ao painel da plataforma' },
];

/**
 * Seeds a tabela `roles` (1 seeder = 1 tabela).
 *
 * Idempotente: busca por nome (UNIQUE) antes de persistir. Nenhuma outra
 * tabela é criada aqui — os scopes estão em `scopes.seeder.ts` e o vínculo
 * role→scope em `role-scopes.seeder.ts`.
 */
export default class RolesSeeder implements Seeder<EntityManager> {
  public readonly name = 'roles';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    const em = ctx.em;

    for (const item of ROLE_CATALOG) {
      const existing: Role | null = await em.findOne(Role, { name: item.name });

      if (!existing) {
        em.persist(Role.create(item));
      }
    }

    await em.flush();

    console.log(`[seed] roles garantidas: ${ROLE_CATALOG.map((role) => role.name).join(', ')}`);
  }
}
