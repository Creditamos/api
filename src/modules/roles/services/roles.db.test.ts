/**
 * Perfis e permissões (F34 / PROD-02) contra um Postgres de verdade.
 *
 * Só roda com BOT_FLOW_TEST_DB apontando para um banco descartável já migrado
 * e com os seeds (o `bun test` comum pula este arquivo). Exemplo:
 *
 *   BOT_FLOW_TEST_DB=creditamos_bottest DB_USER=bottest DB_PASSWORD=bottest \
 *     bun test src/modules/roles/services/roles.db.test.ts
 */
import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { type EntityManager, MikroORM } from '@mikro-orm/postgresql';
import mikroOrmConfig from '../../../mikro-orm.config';
import { Role } from '../../auth/entities/role.entity';
import { RoleScope } from '../../auth/entities/role-scope.entity';
import { Scope } from '../../auth/entities/scope.entity';
import { UserRole } from '../../auth/entities/user-role.entity';
import { RolesService } from './roles.service';

const DB: string | undefined = process.env.BOT_FLOW_TEST_DB;
const suite = DB ? describe : describe.skip;

async function loadEntities(): Promise<unknown[]> {
  const root: string = new URL('../../../', import.meta.url).pathname;
  const entities: unknown[] = [];
  for await (const file of new Bun.Glob('**/*.entity.ts').scan(root)) {
    const mod: Record<string, unknown> = await import(`${root}${file}`);
    for (const value of Object.values(mod)) {
      if (typeof value === 'function' && /^class /.test(String(value))) entities.push(value);
    }
  }
  return entities;
}

function service(em: EntityManager): RolesService {
  return new RolesService(
    em.getRepository(Role),
    em.getRepository(RoleScope),
    em.getRepository(Scope),
    em.getRepository(UserRole),
    em,
  );
}

suite('roles (Postgres)', () => {
  let orm: MikroORM;
  const roleIds: string[] = [];

  beforeAll(async () => {
    orm = await MikroORM.init({
      ...mikroOrmConfig,
      dbName: DB,
      debug: false,
      entities: (await loadEntities()) as never[],
    });
  });

  afterAll(async () => {
    const conn = orm.em.getConnection();
    for (const id of roleIds) {
      await conn.execute('DELETE FROM role_scopes WHERE role_id = ?', [id]);
      await conn.execute('DELETE FROM roles WHERE id = ?', [id]);
    }
    await orm.close();
  });

  it('saves the permissions of an existing role: unchanged, added, removed and swapped', async () => {
    const scopes = await orm.em.fork().find(Scope, {
      name: { $in: ['clients:read', 'products:read', 'leads:read'] },
    });
    const id = (name: string): string => {
      const scope = scopes.find((s) => s.name === name);
      if (!scope) throw new Error(`scope ${name} missing`);
      return scope.id;
    };
    const names = (role: { scopes: { name: string }[] } | null): string[] =>
      (role?.scopes ?? []).map((s) => s.name).sort();

    const created = await service(orm.em.fork()).create({
      name: `QA F34 ${Date.now()}`,
      scope_ids: [id('clients:read'), id('products:read')],
    });
    roleIds.push(created.id);

    // Salvar sem mudanças (o caso do PROD-02).
    const same = await service(orm.em.fork()).update(created.id, {
      scope_ids: [id('clients:read'), id('products:read')],
    });
    expect(names(same)).toEqual(['clients:read', 'products:read']);

    const added = await service(orm.em.fork()).update(created.id, {
      scope_ids: [id('clients:read'), id('products:read'), id('leads:read')],
    });
    expect(names(added)).toEqual(['clients:read', 'leads:read', 'products:read']);

    const removed = await service(orm.em.fork()).update(created.id, {
      scope_ids: [id('leads:read')],
    });
    expect(names(removed)).toEqual(['leads:read']);

    const swapped = await service(orm.em.fork()).update(created.id, {
      scope_ids: [id('products:read'), id('products:read')],
    });
    expect(names(swapped)).toEqual(['products:read']);

    const reloaded = await service(orm.em.fork()).findOne(created.id);
    expect(names(reloaded)).toEqual(['products:read']);
  });
});
