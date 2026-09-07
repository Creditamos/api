import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import { AdminUser } from '../../src/modules/auth/admin-user.entity';

const DEFAULT_SEED_EMAIL = 'admin@creditamos.com';
const DEFAULT_SEED_PASSWORD = 'creditamos-admin';

/**
 * Seed idempotente do administrador inicial (SUPER_ADMIN).
 *
 * Credenciais vêm de ADMIN_SEED_EMAIL / ADMIN_SEED_PASSWORD. Em re-seeds o
 * password só é re-hashado quando deixa de verificar (seed não destrutivo —
 * sessões existentes sobrevivem).
 */
export default class AdminUsersSeeder implements Seeder<EntityManager> {
  public readonly name = 'admin-users';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    const em = ctx.em;

    const email = (process.env.ADMIN_SEED_EMAIL ?? DEFAULT_SEED_EMAIL).trim().toLowerCase();
    const password = process.env.ADMIN_SEED_PASSWORD ?? DEFAULT_SEED_PASSWORD;

    if (password === DEFAULT_SEED_PASSWORD || password === 'change-me') {
      console.warn(
        `[seed] ADMIN_SEED_PASSWORD não configurado — usando valor de desenvolvimento. ` +
          `Defina ADMIN_SEED_EMAIL/ADMIN_SEED_PASSWORD antes de rodar em produção.`,
      );
    }

    const existing: AdminUser | null = await em.findOne(AdminUser, { email });

    if (existing) {
      const passwordStillMatches: boolean = await Bun.password.verify(
        password,
        existing.passwordHash,
      );

      if (!passwordStillMatches) {
        existing.passwordHash = await Bun.password.hash(password, { algorithm: 'argon2id' });
      }

      existing.isActive = true;
      existing.role = 'SUPER_ADMIN';
      await em.flush();
      console.log(`[seed] admin "${email}" garantido (SUPER_ADMIN, ativo)`);
      return;
    }

    const admin: AdminUser = AdminUser.create({
      name: 'Administrador Creditamos',
      email,
      passwordHash: await Bun.password.hash(password, { algorithm: 'argon2id' }),
      role: 'SUPER_ADMIN',
    });

    em.persist(admin);
    await em.flush();
    console.log(`[seed] admin "${email}" criado (SUPER_ADMIN)`);
  }
}
