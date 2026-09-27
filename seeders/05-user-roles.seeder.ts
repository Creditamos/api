import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import { Role } from '../src/modules/auth/entities/role.entity';
import { User } from '../src/modules/auth/entities/user.entity';
import { UserRole } from '../src/modules/auth/entities/user-role.entity';

const DEFAULT_SEED_EMAIL: string = 'admin@creditamos.com.br';
const SUPER_ADMIN_ROLE_NAME: string = 'SUPER_ADMIN';

/**
 * Seeds a tabela `user_roles` (1 seeder = 1 tabela).
 *
 * Consulta o usuário (`users`) e a role (`roles`) criados pelos seus próprios
 * seeders e persiste apenas o vínculo. Idempotente: verifica a unique
 * (user_id, role_id) antes de persistir.
 */
export default class UserRolesSeeder implements Seeder<EntityManager> {
  public readonly name = 'user-roles';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    const em = ctx.em;
    const email: string = (process.env.ADMIN_SEED_EMAIL ?? DEFAULT_SEED_EMAIL).trim().toLowerCase();

    const user: User = await em.findOneOrFail(User, { email });
    const role: Role = await em.findOneOrFail(Role, { name: SUPER_ADMIN_ROLE_NAME });

    const alreadyBound: UserRole | null = await em.findOne(UserRole, { user, role });

    if (!alreadyBound) {
      em.persist(UserRole.create(user, role));
      await em.flush();
    }

    console.log(`[seed] vínculo user_roles garantido: ${email} → ${SUPER_ADMIN_ROLE_NAME}`);
  }
}
