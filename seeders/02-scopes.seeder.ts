import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import { Scope } from '../src/modules/auth/entities/scope.entity';

interface ScopeCatalogResource {
  resource: string;
  actions: readonly string[];
}

const SCOPE_CATALOG: readonly ScopeCatalogResource[] = [
  { resource: 'clients', actions: ['read', 'create', 'update', 'delete', 'release'] },
  { resource: 'proposals', actions: ['read', 'create', 'update', 'delete', 'approve', 'reject'] },
  { resource: 'suppliers', actions: ['read', 'create', 'update', 'delete'] },
  { resource: 'operators', actions: ['read', 'create', 'update', 'delete'] },
  { resource: 'products', actions: ['read', 'create', 'update', 'delete'] },
  { resource: 'users', actions: ['read', 'create', 'update', 'delete'] },
  { resource: 'roles', actions: ['read', 'create', 'update', 'delete'] },
  { resource: 'leads', actions: ['read', 'update'] },
  { resource: 'whatsapp', actions: ['manage'] },
];

/**
 * Seeds a tabela `scopes` (1 seeder = 1 tabela).
 *
 * Padrão `{resource}:{action}` (ex.: `clients:read`). Idempotente: busca por
 * nome (UNIQUE) antes de persistir. A associação role→scope é feito em
 * `role-scopes.seeder.ts`.
 */
export default class ScopesSeeder implements Seeder<EntityManager> {
  public readonly name = 'scopes';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    const em = ctx.em;

    for (const resource of SCOPE_CATALOG) {
      for (const action of resource.actions) {
        const name: string = `${resource.resource}:${action}`;
        const existing: Scope | null = await em.findOne(Scope, { name });

        if (!existing) {
          em.persist(
            Scope.create({
              name,
              description: `Permite ${action} em ${resource.resource}`,
            }),
          );
        }
      }
    }

    await em.flush();

    console.log('[seed] catálogo de scopes garantido');
  }
}
