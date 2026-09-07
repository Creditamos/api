import 'reflect-metadata';
import type { EntityManager } from '@mikro-orm/core';
import { MikroORM } from '@mikro-orm/postgresql';
import mikroOrmConfig from '../../src/mikro-orm.config';
import { AdminSession } from '../../src/modules/auth/admin-session.entity';
import { AdminUser } from '../../src/modules/auth/admin-user.entity';
import { BotSession } from '../../src/modules/bot-flow/bot-session.entity';
import { Client } from '../../src/modules/clients/client.entity';
import { Operator } from '../../src/modules/operators/operator.entity';
import { Product } from '../../src/modules/products/product.entity';
import { CreditProposal } from '../../src/modules/proposals/credit-proposal.entity';
import { CompanySupplier } from '../../src/modules/suppliers/company-supplier.entity';
import { Supplier } from '../../src/modules/suppliers/supplier.entity';

/**
 * Atlas seeding bootstrap. Initializes MikroORM and provides the forked
 * EntityManager to every seeder through the `ctx.em` handle.
 */

interface BootstrapContext {
  em: EntityManager;
}

export default async function bootstrap(): Promise<BootstrapContext> {
  const orm: MikroORM = await MikroORM.init({
    ...mikroOrmConfig,
    entities: [
      Supplier,
      Product,
      Operator,
      Client,
      CreditProposal,
      BotSession,
      CompanySupplier,
      AdminUser,
      AdminSession,
    ],
  });

  return { em: orm.em.fork() };
}
