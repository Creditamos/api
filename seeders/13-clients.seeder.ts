import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import { Client } from '../src/modules/clients/entities/client.entity';
import {
  ClientClass,
  type ClientPersonType,
} from '../src/modules/clients/entities/client-class.entity';
import { ClientSubclass } from '../src/modules/clients/entities/client-subclass.entity';

interface ClientSeedSpec {
  code: string;
  personType: ClientPersonType;
  documentNumber: string;
  name: string;
  classCode?: string;
  subclassCode?: string;
  phone?: string;
  masterAgentCode?: string;
  headquartersCode?: string;
}

/**
 * Documentos válidos (CPF/CNPJ com dígitos verificadores conferidos). O CPF
 * inválido do seeder antigo (Paulo Master) foi substituído.
 */
const CLIENT_CATALOG: readonly ClientSeedSpec[] = [
  {
    code: '1',
    personType: 'INDIVIDUAL',
    documentNumber: '88071587281',
    name: 'Paulo Master',
    classCode: '1',
    subclassCode: '1.11',
    phone: '5519988257631',
  },
  {
    code: '2',
    personType: 'CORPORATE',
    documentNumber: '43003962000107',
    name: 'Alfa Comércio LTDA',
    classCode: '1',
    subclassCode: '1.4',
    phone: '5519988257631',
    masterAgentCode: '1',
  },
  {
    code: '3',
    personType: 'INDIVIDUAL',
    documentNumber: '09531702098',
    name: 'Carlos Pereira',
    classCode: '1',
    phone: '5519988257631',
    headquartersCode: '2',
  },
  {
    code: '4',
    personType: 'INDIVIDUAL',
    documentNumber: '78420810770',
    name: 'Mariana Lima',
    classCode: '1',
    phone: '5519988257631',
    headquartersCode: '2',
  },
  {
    code: '5',
    personType: 'INDIVIDUAL',
    documentNumber: '35890399063',
    name: 'Roberto Alves',
    classCode: '1',
    phone: '5519988257631',
    headquartersCode: '2',
  },
  {
    code: '6',
    personType: 'CORPORATE',
    documentNumber: '47370686000176',
    name: 'Resolve Soluções em Veículos Comerciais LTDA',
    classCode: '1',
    subclassCode: '1.4',
    phone: '5519988257631',
    masterAgentCode: '1',
  },
];

/**
 * Seeds a tabela `clients` (1 seeder = 1 tabela).
 *
 * Consulta class/subclass (`client_classes`/`client_subclasses`) criadas em
 * seus próprios seeders. As referências internas (headquarters / master
 * agent) são self-FK de `clients` e também são resolvidas dentro deste
 * seeder apenas.
 *
 * Idempotente: busca por code (UNIQUE) antes de persistir; os vínculos são
 * definidos apenas quando ausentes.
 */
export default class ClientsSeeder implements Seeder<EntityManager> {
  public readonly name = 'clients';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    const em = ctx.em;
    const clientsByCode: Map<string, Client> = new Map();
    let created = 0;

    for (const item of CLIENT_CATALOG) {
      let client: Client | null = await em.findOne(Client, { code: item.code });

      if (!client) {
        client = Client.create({
          code: item.code,
          personType: item.personType,
          documentNumber: item.documentNumber,
          name: item.name,
          phone: item.phone,
        });
        em.persist(client);
        created += 1;
      }

      clientsByCode.set(item.code, client);
    }

    await em.flush();

    for (const item of CLIENT_CATALOG) {
      const client: Client = clientsByCode.get(item.code) as Client;

      if (item.classCode && !client.class) {
        client.class = await em.findOneOrFail(ClientClass, { code: item.classCode });
      }

      if (item.subclassCode && !client.subclass) {
        client.subclass = await em.findOneOrFail(ClientSubclass, { code: item.subclassCode });
      }

      if (item.masterAgentCode && !client.masterAgent) {
        client.masterAgent = await em.findOneOrFail(Client, { code: item.masterAgentCode });
      }

      if (item.headquartersCode && !client.headquarters) {
        client.headquarters = await em.findOneOrFail(Client, { code: item.headquartersCode });
      }
    }

    await em.flush();

    console.log(`[seed] clients garantidos: ${created} criados de ${CLIENT_CATALOG.length}`);
  }
}
