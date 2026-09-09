import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import {
  ClientClass,
  type ClientPersonType,
} from '../src/modules/clients/entities/client-class.entity';
import { ClientSubclass } from '../src/modules/clients/entities/client-subclass.entity';

const CONSUMIDOR_FINAL_CLASS_CODE: string = '1';

interface ClientSubclassCatalogItem {
  code: string;
  name: string;
  allowedPersonTypes: ClientPersonType[];
}

/**
 * Catálogo definido no domínio (bot-flow): a subclasse "1.11" (Master) é a
 * PARTNER_SUBCLASS_CODE que habilita o fluxo de parceiro.
 */
const CLIENT_SUBCLASS_CATALOG: readonly ClientSubclassCatalogItem[] = [
  { code: '1.1', name: 'Parceiro Vendedor', allowedPersonTypes: ['INDIVIDUAL', 'CORPORATE'] },
  { code: '1.2', name: 'Parceiro Corretor', allowedPersonTypes: ['INDIVIDUAL', 'CORPORATE'] },
  { code: '1.3', name: 'Concessionária', allowedPersonTypes: ['CORPORATE'] },
  { code: '1.4', name: 'Revendedor', allowedPersonTypes: ['CORPORATE'] },
  { code: '1.5', name: 'Lojista', allowedPersonTypes: ['CORPORATE'] },
  { code: '1.6', name: 'Transportadora', allowedPersonTypes: ['CORPORATE'] },
  { code: '1.7', name: 'Frotista', allowedPersonTypes: ['CORPORATE'] },
  { code: '1.8', name: 'Associação', allowedPersonTypes: ['INDIVIDUAL', 'CORPORATE'] },
  { code: '1.9', name: 'Cooperativas', allowedPersonTypes: ['INDIVIDUAL', 'CORPORATE'] },
  { code: '1.10', name: 'Representante', allowedPersonTypes: ['CORPORATE'] },
  { code: '1.11', name: 'Master', allowedPersonTypes: ['INDIVIDUAL', 'CORPORATE'] },
];

/**
 * Seeds a tabela `client_subclasses` (1 seeder = 1 tabela).
 *
 * Consulta a classe (`client_classes`) criada em `classes.seeder.ts` e
 * persiste apenas as subclasses. Idempotente: busca por code (UNIQUE).
 */
export default class SubclassesSeeder implements Seeder<EntityManager> {
  public readonly name = 'subclasses';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    const em = ctx.em;
    const consumidorFinal: ClientClass = await em.findOneOrFail(ClientClass, {
      code: CONSUMIDOR_FINAL_CLASS_CODE,
    });

    for (const item of CLIENT_SUBCLASS_CATALOG) {
      const existing: ClientSubclass | null = await em.findOne(ClientSubclass, { code: item.code });

      if (!existing) {
        em.persist(ClientSubclass.create({ ...item, class: consumidorFinal }));
      }
    }

    await em.flush();

    console.log(`[seed] client_subclasses garantidas: ${CLIENT_SUBCLASS_CATALOG.length}`);
  }
}
