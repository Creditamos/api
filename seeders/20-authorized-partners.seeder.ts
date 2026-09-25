import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import { Client } from '../src/modules/clients/entities/client.entity';
import { ClientClass } from '../src/modules/clients/entities/client-class.entity';
import { ClientSubclass } from '../src/modules/clients/entities/client-subclass.entity';
import { nextClientCode } from '../src/modules/clients/utils/client-code.util';

const PARCEIRO_CLASS_CODE: string = '2';
const PARTNER_SUBCLASS_CODE: string = '1.11';

interface AuthorizedPartnerSeedSpec {
  name: string;
  documentNumber: string;
  phone: string;
  email?: string;
}

/**
 * Parceiros autorizados a operar o canal WhatsApp (bot-flow). O bot vincula o
 * parceiro por CPF/CNPJ ou e-mail e exige que o telefone de origem (WhatsApp)
 * corresponda ao telefone cadastrado; somente Clients com classe "Parceiro"
 * (2) ou subclasse "Parceiro Master" (1.11) são reconhecidos como parceiros.
 */
const AUTHORIZED_PARTNER_CATALOG: readonly AuthorizedPartnerSeedSpec[] = [
  {
    name: 'Vanessa Lopes Monteacutti',
    documentNumber: '26530622837',
    phone: '5519984469656',
    email: 'monteacuttivanessa@gmail.com',
  },
  {
    name: 'Giuliano Gomes',
    documentNumber: '14796389865',
    phone: '5511911700360',
    email: 'giulianogn@gmail.com',
  },
];

/**
 * Seeds os parceiros autorizados (tabela `clients`).
 *
 * Idempotente: busca por documentNumber (UNIQUE) antes de persistir; quando o
 * cliente ainda não existe, o código de cadastro é derivado do maior código
 * vigente +1 (nextClientCode).
 */
export default class AuthorizedPartnersSeeder implements Seeder<EntityManager> {
  public readonly name = 'authorized-partners';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    const em = ctx.em;

    const parceiroClass: ClientClass = await em.findOneOrFail(ClientClass, {
      code: PARCEIRO_CLASS_CODE,
    });
    const masterSubclass: ClientSubclass = await em.findOneOrFail(ClientSubclass, {
      code: PARTNER_SUBCLASS_CODE,
    });

    let created = 0;

    for (const item of AUTHORIZED_PARTNER_CATALOG) {
      const existing: Client | null = await em.findOne(Client, {
        documentNumber: item.documentNumber,
      });

      if (existing) {
        if (!existing.email && item.email) {
          existing.email = item.email;
        }
        continue;
      }

      const client: Client = Client.create({
        code: await nextClientCode(em),
        personType: 'INDIVIDUAL',
        documentNumber: item.documentNumber,
        name: item.name,
        phone: item.phone,
        email: item.email,
        class: parceiroClass,
        subclass: masterSubclass,
      });

      em.persist(client);
      created += 1;
    }

    await em.flush();

    console.log(
      `[seed] parceiros autorizados garantidos: ${created} criados de ${AUTHORIZED_PARTNER_CATALOG.length}`,
    );
  }
}
