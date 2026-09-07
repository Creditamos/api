import type { SeedContext, Seeder } from '@creditamos/atlas';
import { EntityManager } from '@mikro-orm/core';
import { BotSession } from '../../src/modules/bot-flow/bot-session.entity';
import { Client } from '../../src/modules/clients/client.entity';
import { Operator } from '../../src/modules/operators/operator.entity';
import { Product } from '../../src/modules/products/product.entity';
import { CreditProposal } from '../../src/modules/proposals/credit-proposal.entity';
import { CompanySupplier } from '../../src/modules/suppliers/company-supplier.entity';
import { Supplier } from '../../src/modules/suppliers/supplier.entity';
import { Money } from '../../src/value-objects/money.vo';

export default class BootstrapDataSeeder implements Seeder<EntityManager> {
  public readonly name = 'bootstrap-data';

  public async run(ctx: SeedContext<EntityManager>): Promise<void> {
    const em = ctx.em;

    await em.nativeDelete(CreditProposal, {});
    await em.nativeDelete(CompanySupplier, {});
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

    const company = Client.create({
      category: 'HEADQUARTERS',
      personType: 'CORPORATE',
      documentNumber: '43003962000107',
      name: 'Alfa Comércio LTDA',
      phone: '5511999990000',
    });
    em.persist(company);

    const employeeOne: Client = Client.create({
      category: 'EMPLOYEE',
      personType: 'INDIVIDUAL',
      documentNumber: '09531702098',
      name: 'Carlos Pereira',
      phone: '5511999991000',
    });
    employeeOne.headquarters = company;
    em.persist(employeeOne);

    const employeeTwo: Client = Client.create({
      category: 'EMPLOYEE',
      personType: 'INDIVIDUAL',
      documentNumber: '78420810770',
      name: 'Mariana Lima',
      phone: '5511999992000',
    });
    employeeTwo.headquarters = company;
    em.persist(employeeTwo);

    const employeeThree: Client = Client.create({
      category: 'EMPLOYEE',
      personType: 'INDIVIDUAL',
      documentNumber: '35890399063',
      name: 'Roberto Alves',
      phone: '5511999993000',
    });
    employeeThree.headquarters = company;
    em.persist(employeeThree);

    const bindingOne: CompanySupplier = CompanySupplier.create({
      headquarters: company,
      supplier,
      marginRate: '0.0250',
      maxTerm: 24,
    });
    em.persist(bindingOne);

    const proposals: CreditProposal[] = [
      CreditProposal.create({
        client: employeeOne,
        product: personalProduct,
        requestedAmount: Money.create('2500.00'),
        status: 'PENDING',
      }),
      CreditProposal.create({
        client: employeeOne,
        product: personalProduct,
        requestedAmount: Money.create('5000.00'),
        status: 'APPROVED',
      }),
      CreditProposal.create({
        client: employeeTwo,
        product: personalProduct,
        requestedAmount: Money.create('3200.00'),
        status: 'ANALYZING',
      }),
      CreditProposal.create({
        client: employeeTwo,
        product: personalProduct,
        requestedAmount: Money.create('3200.00'),
        status: 'PENDING',
      }),
      CreditProposal.create({
        client: employeeThree,
        product: personalProduct,
        requestedAmount: Money.create('12000.00'),
        status: 'REJECTED',
      }),
    ];
    em.persist(proposals);

    await em.flush();
  }
}
