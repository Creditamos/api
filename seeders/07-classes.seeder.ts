import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import {
  ClientClass,
  type ClientPersonType,
} from '../src/modules/clients/entities/client-class.entity';

interface ClientClassCatalogItem {
  code: string;
  name: string;
  allowedPersonTypes: ClientPersonType[];
}

/**
 * Catálogo definido no domínio (bot-flow): os códigos "1" e "2" são
 * constantes de negócio (CONSUMIDOR_FINAL_CLASS_CODE / PARCEIRO_CLASS_CODE).
 */
const CLIENT_CLASS_CATALOG: readonly ClientClassCatalogItem[] = [
  {
    code: '1',
    name: 'Consumidor Final',
    allowedPersonTypes: ['INDIVIDUAL', 'CORPORATE'],
  },
  {
    code: '2',
    name: 'Parceiro',
    allowedPersonTypes: ['INDIVIDUAL', 'CORPORATE'],
  },
];

/**
 * Seeds a tabela `client_classes` (1 seeder = 1 tabela).
 *
 * Idempotente: busca por code (UNIQUE) antes de persistir. As subclasses são
 * criadas em `subclasses.seeder.ts`.
 */
export default class ClassesSeeder implements Seeder<EntityManager> {
  public readonly name = 'classes';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    const em = ctx.em;

    for (const item of CLIENT_CLASS_CATALOG) {
      const existing: ClientClass | null = await em.findOne(ClientClass, { code: item.code });

      if (!existing) {
        em.persist(ClientClass.create(item));
      }
    }

    await em.flush();

    console.log(
      `[seed] client_classes garantidas: ${CLIENT_CLASS_CATALOG.map((item) => item.code).join(', ')}`,
    );
  }
}
