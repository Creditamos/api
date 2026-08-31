import { MikroORM } from '@mikro-orm/postgresql';
import mikroOrmConfig from '../mikro-orm.config';
import { Client } from '../modules/clients/client.entity';
import { Operator } from '../modules/operators/operator.entity';
import { Product } from '../modules/products/product.entity';
import { CreditProposal } from '../modules/proposals/credit-proposal.entity';
import { Supplier } from '../modules/suppliers/supplier.entity';
import { BotSession } from '../modules/whatsapp/bot-session.entity';
import { Money } from '../value-objects/money.vo';

async function seed(): Promise<void> {
  const orm: MikroORM = await MikroORM.init({
    ...mikroOrmConfig,
    entities: [Supplier, Product, Operator, Client, CreditProposal, BotSession],
  });

  const em = orm.em.fork();

  await em.nativeDelete(CreditProposal, {});
  await em.nativeDelete(Client, {});
  await em.nativeDelete(Product, {});
  await em.nativeDelete(Operator, {});
  await em.nativeDelete(BotSession, {});
  await em.nativeDelete(Supplier, {});

  const supplier: Supplier = Supplier.create({
    name: 'Fornecedora Central',
    category: 'DIGITAL',
  });
  em.persist(supplier);

  const personalProduct: Product = Product.create({
    supplier,
    name: 'Crédito Pessoal',
    clientType: 'INDIVIDUAL',
  });
  const businessProduct: Product = Product.create({
    supplier,
    name: 'Crédito Empresarial',
    clientType: 'CORPORATE',
  });
  em.persist([personalProduct, businessProduct]);

  const operators: Operator[] = [
    Operator.create({
      supplier,
      fullName: 'Ana Souza',
      documentNumber: '43003962000107',
      email: 'ana.souza@creditamos.com',
      phone: '5511999994000',
    }),
    Operator.create({
      supplier,
      fullName: 'Bruno Costa',
      documentNumber: '59483012000155',
      email: 'bruno.costa@creditamos.com',
      phone: '5511999994001',
    }),
    Operator.create({
      supplier,
      fullName: 'Carla Mendes',
      documentNumber: '21583948000166',
      email: 'carla.mendes@creditamos.com',
      phone: '5511999994002',
    }),
    Operator.create({
      supplier,
      fullName: 'Diego Rocha',
      documentNumber: '73450288000177',
      email: 'diego.rocha@creditamos.com',
      phone: '5511999994003',
    }),
    Operator.create({
      supplier,
      fullName: 'Fernanda Lima',
      documentNumber: '81246739000188',
      email: 'fernanda.lima@creditamos.com',
      phone: '5511999994004',
    }),
  ];
  em.persist(operators);

  const masterAgent: Client = Client.create({
    category: 'MASTER_AGENT',
    personType: 'CORPORATE',
    documentNumber: '43003962000107',
    name: 'Master Agente Regional',
  });
  em.persist(masterAgent);

  const clientOne: Client = Client.create({
    category: 'RESELLER',
    personType: 'INDIVIDUAL',
    documentNumber: '09531702098',
    name: 'Carlos Pereira',
    phone: '5511999991000',
  });
  clientOne.masterAgent = masterAgent;

  const clientTwo: Client = Client.create({
    category: 'RESELLER',
    personType: 'INDIVIDUAL',
    documentNumber: '78420810770',
    name: 'Mariana Lima',
    phone: '5511999992000',
  });
  clientTwo.masterAgent = masterAgent;

  const clientThree: Client = Client.create({
    category: 'RESELLER',
    personType: 'INDIVIDUAL',
    documentNumber: '35890399063',
    name: 'Roberto Alves',
    phone: '5511999993000',
  });
  clientThree.masterAgent = masterAgent;

  em.persist([clientOne, clientTwo, clientThree]);

  const proposals: CreditProposal[] = [
    CreditProposal.create({
      client: clientOne,
      product: personalProduct,
      requestedAmount: Money.create('2500.00'),
      status: 'PENDING',
    }),
    CreditProposal.create({
      client: clientOne,
      product: personalProduct,
      requestedAmount: Money.create('5000.00'),
      status: 'APPROVED',
    }),
    CreditProposal.create({
      client: clientTwo,
      product: personalProduct,
      requestedAmount: Money.create('3200.00'),
      status: 'REVIEW',
    }),
    CreditProposal.create({
      client: clientTwo,
      product: businessProduct,
      requestedAmount: Money.create('3200.00'),
      status: 'PENDING',
    }),
    CreditProposal.create({
      client: clientThree,
      product: businessProduct,
      requestedAmount: Money.create('12000.00'),
      status: 'REJECTED',
    }),
  ];
  em.persist(proposals);

  await em.flush();

  const counts = await Promise.all([
    em.count(Supplier),
    em.count(Product),
    em.count(Operator),
    em.count(Client),
    em.count(CreditProposal),
  ]);

  console.log('Seed complete.');
  console.log('  suppliers:', counts[0]);
  console.log('  products:', counts[1]);
  console.log('  operators:', counts[2]);
  console.log('  clients:', counts[3]);
  console.log('  credit_proposals:', counts[4]);

  await orm.close();
}

seed().catch((error: unknown) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
