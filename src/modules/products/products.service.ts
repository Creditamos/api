import { Injectable } from '@nestjs/common';
import { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Product } from '../../entities/product.entity';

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
    @InjectRepository(Product) private readonly repo: EntityRepository<Product>,
  ) {}

  async findAll(): Promise<ProductListItem[]> {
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
}