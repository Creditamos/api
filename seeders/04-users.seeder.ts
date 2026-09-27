import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import { User } from '../src/modules/auth/entities/user.entity';

const DEFAULT_SEED_EMAIL: string = 'admin@creditamos.com.br';
const DEFAULT_SEED_PASSWORD: string = 'creditamos-admin';

/**
 * Seeds a tabela `users` (1 seeder = 1 tabela).
 *
 * Garante o usuário administrador inicial (email UNIQUE). Credenciais vêm de
 * ADMIN_SEED_EMAIL / ADMIN_SEED_PASSWORD. Em re-seeds o password só é
 * re-hashado quando deixa de verificar (seed não destrutivo — sessões
 * existentes sobrevivem). O vínculo com a role é feito em
 * `user-roles.seeder.ts`.
 */
export default class UsersSeeder implements Seeder<EntityManager> {
  public readonly name = 'users';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    const em = ctx.em;

    const email: string = (process.env.ADMIN_SEED_EMAIL ?? DEFAULT_SEED_EMAIL).trim().toLowerCase();
    const password: string = process.env.ADMIN_SEED_PASSWORD ?? DEFAULT_SEED_PASSWORD;

    if (password === DEFAULT_SEED_PASSWORD || password === 'change-me') {
      console.warn(
        `[seed] ADMIN_SEED_PASSWORD não configurado — usando valor de desenvolvimento. ` +
          `Defina ADMIN_SEED_EMAIL/ADMIN_SEED_PASSWORD antes de rodar em produção.`,
      );
    }

    let user: User | null = await em.findOne(User, { email });

    if (!user) {
      user = User.create({
        name: 'Administrador Creditamos',
        email,
        passwordHash: await Bun.password.hash(password, { algorithm: 'argon2id' }),
      });
      em.persist(user);
    } else {
      const passwordStillMatches: boolean = await Bun.password.verify(password, user.passwordHash);

      if (!passwordStillMatches) {
        user.passwordHash = await Bun.password.hash(password, { algorithm: 'argon2id' });
      }
    }

    user.isActive = true;
    await em.flush();

    console.log(`[seed] usuário admin garantido: ${email}`);
  }
}
