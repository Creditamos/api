import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Supplier } from '../../suppliers/supplier.entity';
import type {
  CreateProductDto,
  ProductClassResponse,
  ProductLineOrderResponse,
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

  /**
   * F35 (PROD-03): fornecedor desativado não recebe produto novo, nem na
   * criação nem na troca de fornecedor da edição.
   */
  private async activeSupplier(id: string): Promise<Supplier> {
    const supplier: Supplier | null = await this.supplierRepo.findOne({ id });
    if (!supplier) {
      throw new BadRequestException(`Fornecedor não encontrado: ${id}`);
    }
    if (!supplier.isActive) {
      throw new BadRequestException('Fornecedor inativo: reative-o para cadastrar produtos.');
    }
    return supplier;
  }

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
    const supplier: Supplier = await this.activeSupplier(data.supplier_id);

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
    // F17: banco novo entra no fim da ordem da linha.
    if (subclass) product.linePriority = await this.nextLinePriority(subclass.id);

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

    // F35: só a troca de fornecedor exige um ativo. O produto de um
    // fornecedor desativado depois continua editável.
    if (data.supplier_id && data.supplier_id !== product.supplier.id) {
      product.supplier = await this.activeSupplier(data.supplier_id);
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

    if (data.subclass_id !== undefined && data.subclass_id !== (product.subclass?.id ?? null)) {
      if (data.subclass_id) {
        const subclass = await this.subclassRepo.findOne({ id: data.subclass_id });
        if (!subclass) {
          throw new BadRequestException(`Subclasse de produto não encontrada: ${data.subclass_id}`);
        }
        product.subclass = subclass;
        // F17: mudou de linha, vai para o fim da ordem da nova linha.
        product.linePriority = await this.nextLinePriority(subclass.id);
      } else {
        product.subclass = undefined;
        product.linePriority = undefined;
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

  /** F17: as linhas de produto com os bancos na ordem de preferência. */
  public async lineOrder(): Promise<ProductLineOrderResponse[]> {
    const lines: ProductSubclass[] = await this.subclassRepo.find(
      { isActive: true },
      { populate: ['class'], orderBy: { code: 'ASC' } },
    );
    const products: Product[] = await this.repo.find(
      { subclass: { $ne: null } },
      { populate: ['supplier'], orderBy: { linePriority: 'ASC', name: 'ASC' } },
    );
    return lines.map((line) => ({
      subclassId: line.id,
      code: line.code,
      name: line.name,
      className: line.class?.name ?? null,
      products: products
        .filter((product) => product.subclass?.id === line.id)
        .map((product) => ({
          id: product.id,
          code: product.code,
          name: product.name,
          supplier: product.supplier.name,
          supplierId: product.supplier.id,
          supplierActive: product.supplier.isActive,
          clientTypes: product.clientTypes,
          isActive: product.isActive,
          linePriority: product.linePriority ?? null,
        })),
    }));
  }

  /**
   * F17: grava a nova ordem da linha. A lista precisa ter todos os produtos da
   * linha, cada um uma vez.
   */
  public async updateLineOrder(
    subclassId: string,
    productIds: string[],
  ): Promise<ProductLineOrderResponse> {
    const line: ProductSubclass | null = await this.subclassRepo.findOne({ id: subclassId });
    if (!line) throw new BadRequestException('Linha de produto não encontrada');

    const current: Product[] = await this.repo.find({ subclass: subclassId });
    const currentIds: Set<string> = new Set(current.map((product) => product.id));
    const unique: Set<string> = new Set(productIds);
    if (
      unique.size !== productIds.length ||
      unique.size !== currentIds.size ||
      productIds.some((id) => !currentIds.has(id))
    ) {
      throw new BadRequestException('Envie todos os produtos da linha, cada um uma vez.');
    }

    await this.em.transactional(async (em) => {
      // Zera antes de numerar de novo: a posição é única dentro da linha.
      await em.nativeUpdate(Product, { subclass: subclassId }, { linePriority: null });
      for (const [index, id] of productIds.entries()) {
        await em.nativeUpdate(Product, { id }, { linePriority: index + 1 });
      }
    });

    this.em.clear();
    const all: ProductLineOrderResponse[] = await this.lineOrder();
    const updated: ProductLineOrderResponse | undefined = all.find(
      (item) => item.subclassId === subclassId,
    );
    if (!updated) throw new BadRequestException('Linha de produto inativa');
    return updated;
  }

  private async nextLinePriority(subclassId: string): Promise<number> {
    const rows = await this.em
      .getConnection()
      .execute<{ max: number | null }[]>(
        'select max(line_priority) as max from products where subclass_id = ?',
        [subclassId],
      );
    return Number(rows[0]?.max ?? 0) + 1;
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
      linePriority: product.linePriority ?? null,
      createdAt: product.createdAt.toISOString(),
    };
  }
}
