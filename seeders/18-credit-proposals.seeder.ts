import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import { Client } from '../src/modules/clients/entities/client.entity';
import { Operator } from '../src/modules/operators/entities/operator.entity';
import { Product } from '../src/modules/products/entities/product.entity';
import { CreditProposal } from '../src/modules/proposals/entities/credit-proposal.entity';
import { Supplier } from '../src/modules/suppliers/supplier.entity';
import { Money } from '../src/value-objects/money.vo';

const ITAU_SUPPLIER_CODE: string = '341';
const PERSONAL_PRODUCT_CODE: string = '002';

interface ProposalSeedSpec {
  clientCode: string;
  operatorCpf?: string;
  requestedAmount: string;
  status: string;
}

const PROPOSAL_CATALOG: readonly ProposalSeedSpec[] = [
  {
    clientCode: '3',
    operatorCpf: '39053344705',
    requestedAmount: '2500.00',
    status: 'PENDING',
  },
  {
    clientCode: '3',
    operatorCpf: '39053344705',
    requestedAmount: '5000.00',
    status: 'APPROVED',
  },
  {
    clientCode: '4',
    operatorCpf: '69257541916',
    requestedAmount: '3200.00',
    status: 'REVIEW',
  },
  {
    clientCode: '4',
    operatorCpf: '69257541916',
    requestedAmount: '3200.00',
    status: 'PENDING',
  },
  { clientCode: '5', requestedAmount: '12000.00', status: 'REJECTED' },
];

/**
 * Seeds a tabela `credit_proposals` (1 seeder = 1 tabela).
 *
 * Consulta client (`clients`), product (`products`) e operator (`operators`)
 * criados pelos seus próprios seeders — não cria nenhum deles. Idempotente
 * por busca + criação (a tabela não possui chave natural além de id /
 * external_key): localiza a combinação client + product + valor + status
 * antes de persistir.
 */
export default class CreditProposalsSeeder implements Seeder<EntityManager> {
  public readonly name = 'credit-proposals';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    const em = ctx.em;
    const itau: Supplier = await em.findOneOrFail(Supplier, { code: ITAU_SUPPLIER_CODE });
    const personalProduct: Product = await em.findOneOrFail(Product, {
      supplier: itau,
      code: PERSONAL_PRODUCT_CODE,
    });

    for (const item of PROPOSAL_CATALOG) {
      const client: Client = await em.findOneOrFail(Client, { code: item.clientCode });
      const existing: CreditProposal | null = await em.findOne(CreditProposal, {
        client,
        product: personalProduct,
        requestedAmount: item.requestedAmount,
        status: item.status,
      });

      if (existing) {
        continue;
      }

      const operator: Operator | null = item.operatorCpf
        ? await em.findOneOrFail(Operator, { cpf: item.operatorCpf })
        : null;

      em.persist(
        CreditProposal.create({
          client,
          product: personalProduct,
          operator: operator ?? undefined,
          requestedAmount: Money.create(item.requestedAmount),
          status: item.status,
        }),
      );
    }

    await em.flush();

    console.log(`[seed] credit_proposals garantidos: ${PROPOSAL_CATALOG.length}`);
  }
}
