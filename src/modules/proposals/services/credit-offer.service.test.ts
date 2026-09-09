import { describe, expect, it } from 'bun:test';
import type { EntityRepository } from '@mikro-orm/core';
import { InactiveCompanyException } from '../../../errors';
import { Money } from '../../../value-objects/money.vo';
import type { Client } from '../../clients/entities/client.entity';
import type { Product } from '../../products/entities/product.entity';
import type { CompanySupplier } from '../../suppliers/entities/company-supplier.entity';
import { CreditOfferService } from '../services/credit-offer.service';

const CLIENT_ID: string = 'client-00000000-0000-0000-0000-000000000001';
const HQ_ID: string = 'hq-00000000-0000-0000-0000-000000000002';
const SUPPLIER_ID: string = 'supplier-00000000-0000-0000-0000-000000000003';

interface BindingLike {
  supplier: { id: string; isActive: boolean };
  marginRate: string;
  maxTerm: number | null;
}

interface HarnessOptions {
  headquarters?: { id: string; name: string; isActive: boolean } | null;
  bindings?: BindingLike[];
  product?: Product | null;
}

function buildEmployee(
  headquarters?: { id: string; name: string; isActive: boolean } | null,
): Client {
  return {
    id: CLIENT_ID,
    personType: 'INDIVIDUAL',
    headquarters: headquarters ?? undefined,
  } as unknown as Client;
}

function buildProduct(supplierId: string = SUPPLIER_ID): Product {
  return {
    id: 'product-00000000-0000-0000-0000-000000000001',
    name: 'Crédito Pessoal',
    clientTypes: ['INDIVIDUAL'],
    supplier: { id: supplierId } as Product['supplier'],
  } as unknown as Product;
}

function buildService(options: HarnessOptions): CreditOfferService {
  const {
    headquarters = { id: HQ_ID, name: 'Alfa Comércio LTDA', isActive: true },
    bindings = [
      { supplier: { id: SUPPLIER_ID, isActive: true }, marginRate: '0.0250', maxTerm: 24 },
    ],
    product = buildProduct(),
  } = options;

  const clientRepo: EntityRepository<Client> = {
    findOne: async () => buildEmployee(headquarters),
  } as unknown as EntityRepository<Client>;

  const companySupplierRepo: EntityRepository<CompanySupplier> = {
    find: async () =>
      bindings.map((binding) => ({
        supplier: binding.supplier,
        marginRate: binding.marginRate,
        maxTerm: binding.maxTerm,
      })),
    findOne: async () =>
      bindings.length > 0
        ? ({
            supplier: { id: SUPPLIER_ID, isActive: true },
            marginRate: bindings[0]?.marginRate ?? '0',
            maxTerm: bindings[0]?.maxTerm ?? null,
          } as unknown as CompanySupplier)
        : null,
  } as unknown as EntityRepository<CompanySupplier>;

  const productRepo: EntityRepository<Product> = {
    findOne: async () => product,
  } as unknown as EntityRepository<Product>;

  return new CreditOfferService(clientRepo, companySupplierRepo, productRepo);
}

function buildServiceWithProductRepo(
  findOne: (where: object) => Promise<Product | null>,
): CreditOfferService {
  const clientRepo: EntityRepository<Client> = {
    findOne: async () => buildEmployee({ id: HQ_ID, name: 'Alfa Comércio LTDA', isActive: true }),
  } as unknown as EntityRepository<Client>;

  const companySupplierRepo: EntityRepository<CompanySupplier> = {
    find: async () => [
      { supplier: { id: SUPPLIER_ID, isActive: true }, marginRate: '0.0250', maxTerm: 24 },
    ],
    findOne: async () => ({
      supplier: { id: SUPPLIER_ID, isActive: true },
      marginRate: '0.0250',
      maxTerm: 24,
    }),
  } as unknown as EntityRepository<CompanySupplier>;

  const productRepo: EntityRepository<Product> = {
    findOne: async (where: object) => findOne(where),
  } as unknown as EntityRepository<Product>;

  return new CreditOfferService(clientRepo, companySupplierRepo, productRepo);
}

describe('CreditOfferService', () => {
  it('returns an offer with the product and a limit derived from the negotiated margin', async () => {
    const service: CreditOfferService = buildService({});
    const offer = await service.buildOffer(buildEmployee());

    expect(offer).not.toBeNull();
    expect(offer?.product.id).toBe('product-00000000-0000-0000-0000-000000000001');
    expect(offer?.marginRate).toBe('0.0250');
    expect(offer?.maxTerm).toBe(24);
    expect(offer?.preApprovedLimit.equals(Money.create('10250.00'))).toBe(true);
  });

  it('returns null when the company has no active supplier binding', async () => {
    const service: CreditOfferService = buildService({
      bindings: [
        { supplier: { id: SUPPLIER_ID, isActive: false }, marginRate: '0.0250', maxTerm: null },
      ],
    });

    const offer = await service.buildOffer(buildEmployee());
    expect(offer).toBeNull();
  });

  it('returns null when no eligible product is available', async () => {
    const service: CreditOfferService = buildService({
      product: null,
      bindings: [
        { supplier: { id: SUPPLIER_ID, isActive: true }, marginRate: '0.0250', maxTerm: null },
      ],
    });

    const offer = await service.buildOffer(buildEmployee());
    expect(offer).toBeNull();
  });

  it('throws InactiveCompanyException when the company is inactive', async () => {
    const service: CreditOfferService = buildService({
      headquarters: { id: HQ_ID, name: 'Alfa Comércio LTDA', isActive: false },
    });

    await expect(service.buildOffer(buildEmployee())).rejects.toBeInstanceOf(
      InactiveCompanyException,
    );
  });

  it('throws InactiveCompanyException when the employee has no company', async () => {
    const service: CreditOfferService = buildService({ headquarters: null });

    await expect(service.buildOffer(buildEmployee())).rejects.toBeInstanceOf(
      InactiveCompanyException,
    );
  });

  it('scopes the product query to the company active suppliers and the employee client type', async () => {
    const calls: Array<{ where: object }> = [];
    const service: CreditOfferService = buildServiceWithProductRepo(async (where) => {
      calls.push({ where });
      return buildProduct();
    });

    await service.buildOffer(buildEmployee());

    expect(calls).toHaveLength(1);
    const where = calls[0]?.where as {
      isActive: boolean;
      clientTypes: { $contains: string[] };
      supplier?: { id?: object };
    };
    expect(where.isActive).toBe(true);
    expect(where.clientTypes).toEqual({ $contains: ['INDIVIDUAL'] });
    expect(where.supplier).toEqual({ id: { $in: [SUPPLIER_ID] } });
  });
});
