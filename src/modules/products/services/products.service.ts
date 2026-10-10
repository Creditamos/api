import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Supplier } from '../../suppliers/supplier.entity';
import type {
  CreateProductDto,
  ProductClassResponse,
  ProductResponse,
  UpdateProductDto,
} from '../dto/product.dto';
import { Product } from '../entities/product.entity';
import { ProductClass } from '../entities/product-class.entity';
import { ProductSubclass } from '../entities/product-subclass.entity';

export type { ProductResponse as ProductListItem };

@Injectable()
export class ProductsService {
  public constructor(
    @InjectRepository(Product)
    private readonly repo: EntityRepository<Product>,
    @InjectRepository(ProductClass)
    private readonly classRepo: EntityRepository<ProductClass>,
    @InjectRepository(ProductSubclass)
    private readonly subclassRepo: EntityRepository<ProductSubclass>,
    @InjectRepository(Supplier)
    private readonly supplierRepo: EntityRepository<Supplier>,
    private readonly em: EntityManager,
  ) {}

  public async findAll(active?: boolean): Promise<ProductResponse[]> {
    const filter = active === undefined ? {} : { isActive: active };
    const products = await this.repo.find(filter, {
      populate: ['supplier', 'class', 'subclass'],
      orderBy: { name: 'ASC' },
    });

    return products.map((product) => this.toProductResponse(product));
  }

  public async findById(id: string): Promise<ProductResponse | null> {
    const product = await this.repo.findOne(
      { id },
      { populate: ['supplier', 'class', 'subclass'] },
    );

    if (!product) {
      return null;
    }

    return this.toProductResponse(product);
  }

  public async getClasses(): Promise<ProductClassResponse[]> {
    const classes = await this.classRepo.find(
      { isActive: true },
      { populate: ['subclasses'], orderBy: { code: 'ASC' } },
    );

    return classes.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      subclasses: c.subclasses.getItems().map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
      })),
    }));
  }

  public async create(data: CreateProductDto): Promise<ProductResponse> {
    const supplier = await this.supplierRepo.findOne({ id: data.supplier_id });
    if (!supplier) {
      throw new BadRequestException(`Fornecedor não encontrado: ${data.supplier_id}`);
    }

    const existingCode = await this.repo.findOne({
      supplier,
      code: data.code.trim(),
    });
    if (existingCode) {
      throw new ConflictException(
        `Já existe um produto com o código "${data.code}" para este fornecedor.`,
      );
    }

    const productClass = await this.classRepo.findOne({ id: data.class_id });
    if (!productClass) {
      throw new BadRequestException(`Classe de produto não encontrada: ${data.class_id}`);
    }

    let subclass: ProductSubclass | undefined;
    if (data.subclass_id) {
      const foundSubclass = await this.subclassRepo.findOne({ id: data.subclass_id });
      if (!foundSubclass) {
        throw new BadRequestException(`Subclasse de produto não encontrada: ${data.subclass_id}`);
      }
      subclass = foundSubclass;
    }

    const product = Product.create({
      supplier,
      class: productClass,
      subclass,
      code: data.code.trim(),
      name: data.name.trim(),
      clientTypes: data.client_types ?? ['INDIVIDUAL', 'CORPORATE'],
    });

    this.em.persist(product);
    await this.em.flush();

    return this.toProductResponse(product);
  }

  public async update(id: string, data: UpdateProductDto): Promise<ProductResponse | null> {
    const product = await this.repo.findOne(
      { id },
      { populate: ['supplier', 'class', 'subclass'] },
    );
    if (!product) {
      return null;
    }

    if (data.supplier_id && data.supplier_id !== product.supplier.id) {
      const supplier = await this.supplierRepo.findOne({ id: data.supplier_id });
      if (!supplier) {
        throw new BadRequestException(`Fornecedor não encontrado: ${data.supplier_id}`);
      }
      product.supplier = supplier;
    }

    if (data.code && data.code.trim() !== product.code) {
      const existingCode = await this.repo.findOne({
        supplier: product.supplier,
        code: data.code.trim(),
      });
      if (existingCode && existingCode.id !== product.id) {
        throw new ConflictException(
          `Já existe um produto com o código "${data.code}" para este fornecedor.`,
        );
      }
      product.code = data.code.trim();
    }

    if (data.name !== undefined) {
      product.name = data.name.trim();
    }

    if (data.class_id && (!product.class || data.class_id !== product.class.id)) {
      const productClass = await this.classRepo.findOne({ id: data.class_id });
      if (!productClass) {
        throw new BadRequestException(`Classe de produto não encontrada: ${data.class_id}`);
      }
      product.class = productClass;
    }

    if (data.subclass_id !== undefined) {
      if (data.subclass_id) {
        const subclass = await this.subclassRepo.findOne({ id: data.subclass_id });
        if (!subclass) {
          throw new BadRequestException(`Subclasse de produto não encontrada: ${data.subclass_id}`);
        }
        product.subclass = subclass;
      } else {
        product.subclass = undefined;
      }
    }

    if (data.client_types !== undefined) {
      product.clientTypes = data.client_types;
    }

    if (data.is_active !== undefined) {
      product.isActive = data.is_active;
    }

    await this.em.flush();
    return this.toProductResponse(product);
  }

  public async deactivate(id: string): Promise<boolean> {
    const product = await this.repo.findOne({ id });
    if (!product) {
      return false;
    }

    product.isActive = false;
    await this.em.flush();
    return true;
  }

  private toProductResponse(product: Product): ProductResponse {
    return {
      id: product.id,
      supplier: product.supplier?.name ?? null,
      supplierId: product.supplier?.id ?? null,
      code: product.code,
      name: product.name,
      class: product.class?.name ?? null,
      classId: product.class?.id ?? null,
      subclass: product.subclass?.name ?? null,
      subclassId: product.subclass?.id ?? null,
      clientTypes: product.clientTypes,
      isActive: product.isActive,
      createdAt: product.createdAt.toISOString(),
    };
  }
}
