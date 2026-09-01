import type { SeedContext, Seeder } from '@creditamos/atlas';
import type { EntityManager } from '@mikro-orm/core';
import { Client } from '../../src/modules/clients/client.entity';
import { Operator } from '../../src/modules/operators/operator.entity';
import { Product } from '../../src/modules/products/product.entity';
import { CreditProposal } from '../../src/modules/proposals/credit-proposal.entity';
import { Supplier } from '../../src/modules/suppliers/supplier.entity';
import { BotSession } from '../../src/modules/whatsapp/bot-session.entity';
import { Money } from '../../src/value-objects/money.vo';

export default class BootstrapDataSeeder implements Seeder<EntityManager> {
  public readonly name = 'bootstrap-data';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    const em = ctx.em;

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

    const personalProduct = Product.create({
      supplier,
      name: 'Crédito Pessoal',
      clientType: 'INDIVIDUAL',
    });
    const businessProduct = Product.create({
      supplier,
      name: 'Crédito Empresarial',
      clientType: 'CORPORATE',
    });
    em.persist([personalProduct, businessProduct]);

    const operators = [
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

    const masterAgent = Client.create({
      category: 'MASTER_AGENT',
      personType: 'CORPORATE',
      documentNumber: '43003962000107',
      name: 'Master Agente Regional',
    });
    em.persist(masterAgent);

    const clientOne = Client.create({
      category: 'RESELLER',
      personType: 'INDIVIDUAL',
      documentNumber: '09531702098',
      name: 'Carlos Pereira',
      phone: '5511999991000',
    });
    clientOne.masterAgent = masterAgent;
    em.persist(clientOne);

    const clientTwo = Client.create({
      category: 'RESELLER',
      personType: 'INDIVIDUAL',
      documentNumber: '78420810770',
      name: 'Mariana Lima',
      phone: '5511999992000',
    });
    clientTwo.masterAgent = masterAgent;
    em.persist(clientTwo);

    const clientThree = Client.create({
      category: 'RESELLER',
      personType: 'INDIVIDUAL',
      documentNumber: '35890399063',
      name: 'Roberto Alves',
      phone: '5511999993000',
    });
    clientThree.masterAgent = masterAgent;
    em.persist(clientThree);

    const proposals = [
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
  }
}
