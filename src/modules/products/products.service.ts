import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';
import { Product } from './product.entity';

export interface ProductListItem {
  id: string;
  supplier: string | null;
  name: string;
  clientType: string;
  isActive: boolean;
  createdAt: string;
}

@Injectable()
export class ProductsService {
  public constructor(
    @InjectRepository(Product)
    private readonly repo: EntityRepository<Product>
  ) {}

  public async findAll(): Promise<ProductListItem[]> {
    const products = await this.repo.find({ isActive: true }, { populate: ['supplier'] });

    return products.map((product) => ({
      id: product.id,
      supplier: product.supplier?.name ?? null,
      name: product.name,
      clientType: product.clientType,
      isActive: product.isActive,
      createdAt: product.createdAt.toISOString(),
    }));
  }

  public async findById(id: string): Promise<ProductListItem | null> {
    const product = await this.repo.findOne({ id }, { populate: ['supplier'] });

    if (!product) {
      return null;
    }

    return {
      id: product.id,
      supplier: product.supplier?.name ?? null,
      name: product.name,
      clientType: product.clientType,
      isActive: product.isActive,
      createdAt: product.createdAt.toISOString(),
    };
  }
}
