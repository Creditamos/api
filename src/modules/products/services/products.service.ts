import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';
import { Product, type ProductClientType } from '../entities/product.entity';

export interface ProductListItem {
  id: string;
  supplier: string | null;
  code: string;
  name: string;
  class: string | null;
  subclass: string | null;
  clientTypes: ProductClientType[];
  isActive: boolean;
  createdAt: string;
}

@Injectable()
export class ProductsService {
  public constructor(
    @InjectRepository(Product)
    private readonly repo: EntityRepository<Product>,
  ) {}

  public async findAll(): Promise<ProductListItem[]> {
    const products = await this.repo.find(
      { isActive: true },
      { populate: ['supplier', 'class', 'subclass'] },
    );

    return products.map((product) => ({
      id: product.id,
      supplier: product.supplier?.name ?? null,
      code: product.code,
      name: product.name,
      class: product.class?.name ?? null,
      subclass: product.subclass?.name ?? null,
      clientTypes: product.clientTypes,
      isActive: product.isActive,
      createdAt: product.createdAt.toISOString(),
    }));
  }

  public async findById(id: string): Promise<ProductListItem | null> {
    const product = await this.repo.findOne(
      { id },
      { populate: ['supplier', 'class', 'subclass'] },
    );

    if (!product) {
      return null;
    }

    return {
      id: product.id,
      supplier: product.supplier?.name ?? null,
      code: product.code,
      name: product.name,
      class: product.class?.name ?? null,
      subclass: product.subclass?.name ?? null,
      clientTypes: product.clientTypes,
      isActive: product.isActive,
      createdAt: product.createdAt.toISOString(),
    };
  }
}
