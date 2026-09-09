import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import { Role } from '../src/modules/auth/entities/role.entity';
import { RoleScope } from '../src/modules/auth/entities/role-scope.entity';
import { Scope } from '../src/modules/auth/entities/scope.entity';

const ROLE_NAMES: readonly string[] = ['SUPER_ADMIN', 'ADMIN'];

/**
 * Seeds a tabela `role_scopes` (1 seeder = 1 tabela).
 *
 * Consulta as roles (`roles`) e os scopes (`scopes`) já criados pelos seus
 * próprios seeders e persiste apenas o vínculo. SUPER_ADMIN e ADMIN recebem
 * todos os scopes — a progressão de permissões por role é um refinamento
 * futuro do catálogo.
 *
 * Idempotente: verifica a unique (role_id, scope_id) antes de persistir.
 */
export default class RoleScopesSeeder implements Seeder<EntityManager> {
  public readonly name = 'role-scopes';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    const em = ctx.em;
    const scopes: Scope[] = await em.find(Scope, {});

    for (const roleName of ROLE_NAMES) {
      const role: Role = await em.findOneOrFail(Role, { name: roleName });

      for (const scope of scopes) {
        const alreadyBound: RoleScope | null = await em.findOne(RoleScope, { role, scope });

        if (!alreadyBound) {
          em.persist(RoleScope.create(role, scope));
        }
      }
    }

    await em.flush();

    console.log(`[seed] role_scopes garantidos: ${ROLE_NAMES.join(', ')} → todos os scopes`);
  }
}
