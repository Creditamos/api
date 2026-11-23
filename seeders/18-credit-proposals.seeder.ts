import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import { Client } from '../src/modules/clients/entities/client.entity';
import { Operator } from '../src/modules/operators/entities/operator.entity';
import { Product } from '../src/modules/products/entities/product.entity';
import { CreditProposal } from '../src/modules/proposals/entities/credit-proposal.entity';
import { Supplier } from '../src/modules/suppliers/supplier.entity';
import { Money } from '../src/value-objects/money.vo';

const ITAU_SUPPLIER_CODE: string = '341';
const CREDITAMOS_SUPPLIER_CODE: string = '001';
const PERSONAL_PRODUCT_CODE: string = '002';

const GIULIANO_CPF: string = '14796389865';
const VANESSA_CPF: string = '26530622837';

interface ProposalSeedSpec {
  clientCode: string;
  operatorCpf?: string;
  creditamosOperatorCpf?: string;
  requestedAmount: string;
  status: string;
}

const PROPOSAL_CATALOG: readonly ProposalSeedSpec[] = [
  {
    clientCode: '3',
    operatorCpf: '39053344705',
    creditamosOperatorCpf: GIULIANO_CPF,
    requestedAmount: '2500.00',
    status: 'PENDING',
  },
  {
    clientCode: '3',
    operatorCpf: '39053344705',
    creditamosOperatorCpf: GIULIANO_CPF,
    requestedAmount: '5000.00',
    status: 'APPROVED',
  },
  {
    clientCode: '4',
    operatorCpf: '69257541916',
    creditamosOperatorCpf: VANESSA_CPF,
    requestedAmount: '3200.00',
    status: 'REVIEW',
  },
  {
    clientCode: '4',
    operatorCpf: '69257541916',
    creditamosOperatorCpf: VANESSA_CPF,
    requestedAmount: '3200.00',
    status: 'PENDING',
  },
  {
    clientCode: '5',
    creditamosOperatorCpf: GIULIANO_CPF,
    requestedAmount: '12000.00',
    status: 'REJECTED',
  },
];

/**
 * Seeds a tabela `credit_proposals` (1 seeder = 1 tabela).
 *
 * Consulta client (`clients`), product (`products`) e operator (`operators`)
 * criados pelos seus próprios seeders — não cria nenhum deles. Idempotente
 * por busca + criação (a tabela não possui chave natural além de id /
 * external_key): localiza a combinação client + supplier + valor + status
 * antes de persistir.
 * Toda proposta enviada ao Itaú também é enviada ao Banco Creditamos (operadores Giuliano e Vanessa).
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

    const creditamos: Supplier | null = await em.findOne(Supplier, {
      code: CREDITAMOS_SUPPLIER_CODE,
    });
    const creditamosProduct: Product | null = creditamos
      ? await em.findOne(Product, { supplier: creditamos, code: PERSONAL_PRODUCT_CODE })
      : null;

    let totalPersisted = 0;

    for (const item of PROPOSAL_CATALOG) {
      const client: Client = await em.findOneOrFail(Client, { code: item.clientCode });

      // Proposta para o Itaú
      const existingItau: CreditProposal | null = await em.findOne(CreditProposal, {
        client,
        supplier: itau,
        requestedAmount: item.requestedAmount,
        status: item.status,
      });

      if (!existingItau) {
        const operator: Operator | null = item.operatorCpf
          ? await em.findOne(Operator, { cpf: item.operatorCpf })
          : null;

        em.persist(
          CreditProposal.create({
            client,
            product: personalProduct,
            supplier: itau,
            operator: operator ?? undefined,
            requestedAmount: Money.create(item.requestedAmount),
            status: item.status,
          }),
        );
        totalPersisted++;
      }

      // Proposta espelho para o Banco Creditamos
      if (creditamos) {
        const existingCreditamos: CreditProposal | null = await em.findOne(CreditProposal, {
          client,
          supplier: creditamos,
          requestedAmount: item.requestedAmount,
          status: item.status,
        });

        if (!existingCreditamos) {
          const creditamosOp: Operator | null = item.creditamosOperatorCpf
            ? await em.findOne(Operator, { cpf: item.creditamosOperatorCpf })
            : null;

          em.persist(
            CreditProposal.create({
              client,
              product: creditamosProduct ?? undefined,
              supplier: creditamos,
              operator: creditamosOp ?? undefined,
              requestedAmount: Money.create(item.requestedAmount),
              status: item.status,
            }),
          );
          totalPersisted++;
        }
      }
    }

    await em.flush();

    console.log(`[seed] credit_proposals garantidos (${totalPersisted} criadas para Itaú e Banco Creditamos)`);
  }
}
