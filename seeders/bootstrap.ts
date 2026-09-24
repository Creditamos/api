import 'reflect-metadata';
import type { EntityManager } from '@mikro-orm/core';
import { MikroORM } from '@mikro-orm/postgresql';
import mikroOrmConfig from '../src/mikro-orm.config';
import { Role } from '../src/modules/auth/entities/role.entity';
import { RoleScope } from '../src/modules/auth/entities/role-scope.entity';
import { Scope } from '../src/modules/auth/entities/scope.entity';
import { Session } from '../src/modules/auth/entities/session.entity';
import { User } from '../src/modules/auth/entities/user.entity';
import { UserRole } from '../src/modules/auth/entities/user-role.entity';
import { BotSession } from '../src/modules/bot-flow/entities/bot-session.entity';
import { Client } from '../src/modules/clients/entities/client.entity';
import { ClientClass } from '../src/modules/clients/entities/client-class.entity';
import { ClientGroup } from '../src/modules/clients/entities/client-group.entity';
import { ClientSubclass } from '../src/modules/clients/entities/client-subclass.entity';
import { ClientSubgroup } from '../src/modules/clients/entities/client-subgroup.entity';
import { Operator } from '../src/modules/operators/entities/operator.entity';
import { Product } from '../src/modules/products/entities/product.entity';
import { ProductClass } from '../src/modules/products/entities/product-class.entity';
import { ProductSubclass } from '../src/modules/products/entities/product-subclass.entity';
import { CreditProposal } from '../src/modules/proposals/entities/credit-proposal.entity';
import { CompanySupplier } from '../src/modules/suppliers/entities/company-supplier.entity';
import { SupplierClass } from '../src/modules/suppliers/entities/supplier-class.entity';
import { SupplierSubclass } from '../src/modules/suppliers/entities/supplier-subclass.entity';
import { Supplier } from '../src/modules/suppliers/supplier.entity';

/**
 * Atlas seeding bootstrap. Initializes MikroORM e fornece o EntityManager
 * (fork) a todos os seeders através de `ctx.em`.
 *
 * Este arquivo NÃO cria dados — é apenas o provedor de contexto de
 * persistência. A criação é responsabilidade de cada seeder (1 tabela = 1
 * seeder).
 */

export interface SeedBootstrapContext {
  em: EntityManager;
}

export default async function bootstrap(): Promise<SeedBootstrapContext> {
  const orm: MikroORM = await MikroORM.init({
    ...mikroOrmConfig,
    entities: [
      Supplier,
      SupplierClass,
      SupplierSubclass,
      Product,
      ProductClass,
      ProductSubclass,
      Operator,
      Client,
      ClientClass,
      ClientSubclass,
      ClientGroup,
      ClientSubgroup,
      CreditProposal,
      BotSession,
      CompanySupplier,
      User,
      Session,
      Role,
      Scope,
      UserRole,
      RoleScope,
    ],
  });

  return { em: orm.em.fork() };
}
