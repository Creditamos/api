import { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { InactiveCompanyException } from '../../../errors';
import { Money } from '../../../value-objects/money.vo';
import { Client } from '../../clients/entities/client.entity';
import { Product } from '../../products/entities/product.entity';
import { CompanySupplier } from '../../suppliers/entities/company-supplier.entity';
import type { Supplier } from '../../suppliers/supplier.entity';

export interface CreditOffer {
  product: Product;
  supplier: Supplier;
  preApprovedLimit: Money;
  marginRate: string;
  maxTerm: number | null;
}

/**
 * Domain service that decides which credit offer a verified client receives.
 *
 * Product selection is scoped by the B2B2C wiring: the client must belong to an
 * active company (headquarters) and the offered product must belong to a
 * supplier bound to that company through `company_suppliers`. The pre-approved
 * limit is derived from the negotiated margin on that binding instead of a
 * flat value.
 */
@Injectable()
export class CreditOfferService {
  private static readonly BASE_PRE_APPROVED_LIMIT: string = '10000.00';

  public constructor(
    @InjectRepository(Client) private readonly clientRepo: EntityRepository<Client>,
    @InjectRepository(CompanySupplier)
    private readonly companySupplierRepo: EntityRepository<CompanySupplier>,
    @InjectRepository(Product) private readonly productRepo: EntityRepository<Product>,
  ) {}

  public async buildOffer(client: Client): Promise<CreditOffer | null> {
    const context: OfferContext | null = await this.resolveEligibleContext(client);
    if (!context) return null;

    const product: Product | null = await this.selectProduct(
      context.supplierIds,
      client.personType,
    );
    if (!product) return null;

    const binding: CompanySupplier | null = await this.companySupplierRepo.findOne({
      headquarters: context.headquartersId,
      supplier: product.supplier.id,
      isActive: true,
    });
    if (!binding) return null;

    return {
      product,
      supplier: product.supplier,
      preApprovedLimit: this.preApprovedLimit(binding),
      marginRate: binding.marginRate,
      maxTerm: binding.maxTerm ?? null,
    };
  }

  private async resolveEligibleContext(client: Client): Promise<OfferContext | null> {
    const employee: Client | null = await this.clientRepo.findOne(
      { id: client.id },
      { populate: ['headquarters', 'headquarters.headquarters'] },
    );

    const currentCompany: Client | undefined = employee?.headquarters;
    let matriz = currentCompany;

    while (matriz?.headquarters) {
      matriz = matriz.headquarters;
    }

    if (!currentCompany?.isActive) {
      throw new InactiveCompanyException(currentCompany?.name);
    }

    if (!matriz?.isActive) {
      throw new InactiveCompanyException(matriz?.name);
    }

    const bindings: CompanySupplier[] = await this.companySupplierRepo.find(
      { headquarters: matriz.id, isActive: true },
      { populate: ['supplier'] },
    );

    const supplierIds: string[] = bindings
      .filter((binding) => binding.supplier.isActive)
      .map((binding) => binding.supplier.id);

    if (supplierIds.length === 0) return null;

    return { headquartersId: matriz.id, supplierIds };
  }

  /**
   * Product selection is deterministic and constrained to the active suppliers
   * of the client's company plus the client types the product serves
   * (INDIVIDUAL/CORPORATE).
   */
  private selectProduct(supplierIds: string[], clientType: string): Promise<Product | null> {
    return this.productRepo.findOne(
      {
        isActive: true,
        supplier: { id: { $in: supplierIds } },
        clientTypes: { $contains: [clientType] },
      },
      { populate: ['supplier'], orderBy: { name: 'ASC' } },
    );
  }

  private preApprovedLimit(binding: CompanySupplier): Money {
    const base: Money = Money.create(CreditOfferService.BASE_PRE_APPROVED_LIMIT);
    const factor: Decimal = new Decimal(1).plus(new Decimal(binding.marginRate));
    return base.multiply(factor);
  }
}

interface OfferContext {
  headquartersId: string;
  supplierIds: string[];
}
