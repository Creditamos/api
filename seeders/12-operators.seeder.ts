import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import { Operator } from '../src/modules/operators/entities/operator.entity';
import { Supplier } from '../src/modules/suppliers/supplier.entity';

interface OperatorCatalogItem {
  supplierCode: string;
  code: string;
  fullName: string;
  cpf: string;
  rg: string;
  birthDate: string;
  email: string;
  phone: string;
  region: string;
}

/**
 * CPFs válidos (dígitos verificadores conferidos). Os CPFs do seed antigo que
 * falhavam na validação não foram perpetuados — todo documento de Operator é
 * CPF (PF), nunca CNPJ.
 */
const OPERATOR_CATALOG: readonly OperatorCatalogItem[] = [
  {
    supplierCode: '341',
    code: 'OP-001',
    fullName: 'Gabriel Campos',
    cpf: '39053344705',
    rg: '12.345.678-9',
    birthDate: '1990-04-12',
    email: 'gabriel.campos@creditamos.com.br',
    phone: '5519988257631',
    region: 'SP-Capital',
  },
  {
    supplierCode: '341',
    code: 'OP-002',
    fullName: 'Bruno Costa',
    cpf: '69257541916',
    rg: '23.456.789-0',
    birthDate: '1988-11-23',
    email: 'bruno.costa@creditamos.com.br',
    phone: '5519988257631',
    region: 'SP-Capital',
  },
  {
    supplierCode: '341',
    code: 'OP-003',
    fullName: 'Carla Mendes',
    cpf: '80374494673',
    rg: '34.567.890-1',
    birthDate: '1995-07-05',
    email: 'carla.mendes@creditamos.com.br',
    phone: '5519988257631',
    region: 'SP-Capital',
  },
  {
    supplierCode: '237',
    code: 'OP-004',
    fullName: 'Diego Rocha',
    cpf: '57156888501',
    rg: '45.678.901-2',
    birthDate: '1985-02-17',
    email: 'diego.rocha@creditamos.com.br',
    phone: '5519988257631',
    region: 'RJ-Interior',
  },
  {
    supplierCode: '237',
    code: 'OP-005',
    fullName: 'Fernanda Lima',
    cpf: '33012881700',
    rg: '56.789.012-3',
    birthDate: '1992-09-30',
    email: 'fernanda.lima@creditamos.com.br',
    phone: '5519988257631',
    region: 'MG-Interior',
  },
  {
    supplierCode: '001',
    code: 'OP-006',
    fullName: 'Giuliano Gomes',
    cpf: '14796389865',
    rg: '14.796.389-8',
    birthDate: '1985-06-15',
    email: 'giulianogn@gmail.com',
    phone: '5511911700360',
    region: 'SP-Capital',
  },
  {
    supplierCode: '001',
    code: 'OP-007',
    fullName: 'Vanessa Lopes Monteacutti',
    cpf: '26530622837',
    rg: '26.530.622-8',
    birthDate: '1990-03-20',
    email: 'monteacuttivanessa@gmail.com',
    phone: '5519984469656',
    region: 'SP-Interior',
  },
];

/**
 * Seeds a tabela `operators` (1 seeder = 1 tabela).
 *
 * Consulta o supplier (`suppliers`) criado em `suppliers.seeder.ts` e
 * persiste apenas os operadores (não cria Supplier). Idempotente: busca por
 * `cpf` (UNIQUE) antes de persistir.
 */
export default class OperatorsSeeder implements Seeder<EntityManager> {
  public readonly name = 'operators';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    const em = ctx.em;

    for (const item of OPERATOR_CATALOG) {
      const supplier: Supplier = await em.findOneOrFail(Supplier, { code: item.supplierCode });
      const existing: Operator | null = await em.findOne(Operator, {
        cpf: item.cpf,
      });

      if (!existing) {
        em.persist(
          Operator.create({
            supplier,
            code: item.code,
            fullName: item.fullName,
            cpf: item.cpf,
            rg: item.rg,
            birthDate: new Date(item.birthDate),
            email: item.email,
            phone: item.phone,
            region: item.region,
          }),
        );
      } else {
        // Atualiza campos caso tenham mudado
        let updated = false;
        if (existing.region !== item.region) {
          existing.region = item.region;
          updated = true;
        }
        if (existing.fullName !== item.fullName) {
          existing.fullName = item.fullName;
          updated = true;
        }
        if (existing.phone !== item.phone) {
          existing.phone = item.phone;
          updated = true;
        }
        if (updated) {
          em.persist(existing);
        }
      }
    }

    await em.flush();

    console.log(`[seed] operators garantidos: ${OPERATOR_CATALOG.length}`);
  }
}
