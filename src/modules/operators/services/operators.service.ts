import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { ALL_AREA_CODES } from '../../../common/utils/area-codes';
import { InvalidDocumentException } from '../../../errors/invalid-document.exception';
import { Document } from '../../../value-objects/document.vo';
import { Product } from '../../products/entities/product.entity';
import { Supplier } from '../../suppliers/supplier.entity';
import type { CreateOperatorDto, UpdateOperatorDto } from '../dto/operator.dto';
import {
  type OperatorLinks,
  type OperatorResponse,
  toOperatorResponse,
  toOperatorResponseList,
} from '../dto/operator-response.dto';
import { Operator } from '../entities/operator.entity';
import { OperatorAreaCode } from '../entities/operator-area-code.entity';
import { OperatorProduct } from '../entities/operator-product.entity';

/** F06: o que falta de operador em cada banco, para o aviso no painel. */
export interface SupplierCoverage {
  supplier: { id: string; code: string; name: string };
  /** Operador padrão ativo do banco; `null` quando não há (aviso). */
  defaultOperator: { id: string; fullName: string } | null;
  products: Array<{
    id: string;
    code: string;
    name: string;
    operatorCount: number;
    /** DDDs que nenhum operador ativo do produto atende: vão para o padrão. */
    uncoveredAreaCodes: string[];
  }>;
}

export interface OperatorFilters {
  active?: boolean;
  /** F05: só os operadores que atendem este produto. */
  productId?: string;
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

@Injectable()
export class OperatorsService {
  public constructor(
    @InjectRepository(Operator) private readonly repo: EntityRepository<Operator>,
    @InjectRepository(Supplier) private readonly supplierRepo: EntityRepository<Supplier>,
    private readonly em: EntityManager,
  ) {}

  public async findAll(filters: OperatorFilters = {}): Promise<OperatorResponse[]> {
    const where: Record<string, unknown> = {};
    if (filters.active !== undefined) where.isActive = filters.active;
    if (filters.productId) {
      const links: OperatorProduct[] = await this.em.find(OperatorProduct, {
        product: filters.productId,
      });
      where.id = { $in: links.map((link) => link.operator.id) };
    }
    const operators = await this.repo.find(where, {
      populate: ['supplier'],
      orderBy: { fullName: 'ASC' },
    });

    return toOperatorResponseList(operators, await this.loadLinks(operators.map((o) => o.id)));
  }

  public async findOne(id: string): Promise<OperatorResponse | null> {
    const operator = await this.repo.findOne({ id }, { populate: ['supplier'] });
    return operator ? this.respond(operator) : null;
  }

  public async create(data: CreateOperatorDto): Promise<OperatorResponse> {
    const code: string = data.code.trim();
    const fullName: string = data.full_name.trim();
    const cpf: string = this.assertValidCpf(data.cpf);

    await this.assertUniqueCode(code);
    await this.assertUniqueCpf(cpf);
    if (data.email) await this.assertUniqueEmail(data.email.trim().toLowerCase());

    const supplier = await this.resolveSupplier(data.supplier_id);

    const products: Product[] = await this.resolveProducts(supplier, data.product_ids ?? []);
    const operator = Operator.create({
      supplier,
      code,
      fullName,
      cpf,
      rg: data.rg?.trim() || undefined,
      birthDate: data.birth_date ? new Date(data.birth_date) : undefined,
      phone: data.phone ? digitsOnly(data.phone) : undefined,
      email: data.email ? data.email.trim().toLowerCase() : undefined,
      region: data.region ? data.region.trim() : undefined,
    });

    await this.em.transactional(async (em) => {
      if (data.is_default) await this.clearDefault(em, supplier.id, operator.id);
      operator.isDefault = data.is_default ?? false;
      em.persist(operator);
      for (const product of products) em.persist(OperatorProduct.create(operator, product));
      for (const code of new Set(data.area_codes ?? [])) {
        em.persist(OperatorAreaCode.create(operator, code));
      }
    });
    await this.repo.populate(operator, ['supplier']);
    return this.respond(operator);
  }

  public async update(id: string, data: UpdateOperatorDto): Promise<OperatorResponse | null> {
    const operator = await this.repo.findOne({ id }, { populate: ['supplier'] });
    if (!operator) return null;

    if (data.code !== undefined) {
      const code: string = data.code.trim();
      if (code !== operator.code) {
        await this.assertUniqueCode(code);
        operator.code = code;
      }
    }
    if (data.full_name !== undefined) operator.fullName = data.full_name.trim();

    if (data.cpf !== undefined) {
      const cpf: string = this.assertValidCpf(data.cpf);
      if (cpf !== operator.cpf) {
        await this.assertUniqueCpf(cpf);
        operator.cpf = cpf;
      }
    }
    if (data.email !== undefined) {
      const email: string = data.email.trim().toLowerCase();
      if (email !== operator.email) {
        await this.assertUniqueEmail(email);
        operator.email = email;
      }
    }
    if (data.phone !== undefined) {
      const phone: string = data.phone.trim() ? digitsOnly(data.phone) : '';
      operator.phone = phone || undefined;
    }
    if (data.rg !== undefined) {
      const rg: string = data.rg.trim();
      operator.rg = rg || undefined;
    }
    if (data.birth_date !== undefined) {
      operator.birthDate = data.birth_date ? new Date(data.birth_date) : undefined;
    }
    if (data.region !== undefined) {
      const region: string = data.region.trim();
      operator.region = region || undefined;
    }
    // P51: manter o fornecedor atual é sempre permitido, mesmo inativo.
    const supplierChanged: boolean =
      data.supplier_id !== undefined && data.supplier_id !== operator.supplier?.id;
    if (supplierChanged && data.supplier_id) {
      operator.supplier = await this.resolveSupplier(data.supplier_id);
    }
    if (data.is_active !== undefined) operator.isActive = data.is_active;

    const products: Product[] | undefined =
      data.product_ids !== undefined
        ? await this.resolveProducts(operator.supplier, data.product_ids)
        : undefined;
    // Trocou de banco: o operador deixa de ser o padrão do banco anterior.
    const isDefault: boolean = data.is_default ?? (supplierChanged ? false : operator.isDefault);

    await this.em.transactional(async (em) => {
      if (isDefault && !operator.isDefault) {
        await this.clearDefault(em, operator.supplier.id, operator.id);
      }
      operator.isDefault = isDefault;
      em.persist(operator);

      const currentProducts: OperatorProduct[] = await em.find(
        OperatorProduct,
        { operator: operator.id },
        { populate: ['product'] },
      );
      if (products) {
        const wanted: Set<string> = new Set(products.map((product) => product.id));
        const kept: Set<string> = new Set();
        for (const link of currentProducts) {
          if (wanted.has(link.product.id)) kept.add(link.product.id);
          else em.remove(link);
        }
        for (const product of products) {
          if (!kept.has(product.id)) em.persist(OperatorProduct.create(operator, product));
        }
      } else if (supplierChanged) {
        // Sem lista nova, saem os produtos que eram do banco anterior.
        for (const link of currentProducts) {
          if (link.product.supplier.id !== operator.supplier.id) em.remove(link);
        }
      }

      if (data.area_codes !== undefined) {
        const wanted: Set<string> = new Set(data.area_codes);
        const current: OperatorAreaCode[] = await em.find(OperatorAreaCode, {
          operator: operator.id,
        });
        const kept: Set<string> = new Set();
        for (const link of current) {
          if (wanted.has(link.areaCode)) kept.add(link.areaCode);
          else em.remove(link);
        }
        for (const code of wanted) {
          if (!kept.has(code)) em.persist(OperatorAreaCode.create(operator, code));
        }
      }
    });
    await this.repo.populate(operator, ['supplier']);
    return this.respond(operator);
  }

  public async deactivate(id: string): Promise<boolean> {
    const operator = await this.repo.findOne({ id });
    if (!operator) return false;
    operator.isActive = false;
    await this.em.persist(operator).flush();
    return true;
  }

  public async reactivate(id: string): Promise<boolean> {
    const operator = await this.repo.findOne({ id });
    if (!operator) return false;
    operator.isActive = true;
    await this.em.persist(operator).flush();
    return true;
  }

  /** F06: bancos ativos com produtos ativos, e o que falta de operador em cada um. */
  public async coverage(): Promise<SupplierCoverage[]> {
    const products: Product[] = await this.em.find(
      Product,
      { isActive: true, supplier: { isActive: true } },
      { populate: ['supplier'], orderBy: { supplier: { code: 'ASC' }, code: 'ASC' } },
    );
    const supplierIds: string[] = [...new Set(products.map((product) => product.supplier.id))];
    const operators: Operator[] = supplierIds.length
      ? await this.repo.find({ supplier: { $in: supplierIds }, isActive: true })
      : [];
    const links: Map<string, OperatorLinks> = await this.loadLinks(operators.map((o) => o.id));

    const bySupplier: Map<string, SupplierCoverage> = new Map();
    for (const product of products) {
      const supplier: Supplier = product.supplier;
      let entry: SupplierCoverage | undefined = bySupplier.get(supplier.id);
      if (!entry) {
        const fallback: Operator | undefined = operators.find(
          (operator) => operator.supplier.id === supplier.id && operator.isDefault,
        );
        entry = {
          supplier: { id: supplier.id, code: supplier.code, name: supplier.name },
          defaultOperator: fallback ? { id: fallback.id, fullName: fallback.fullName } : null,
          products: [],
        };
        bySupplier.set(supplier.id, entry);
      }

      const serving: Operator[] = operators.filter((operator) =>
        links.get(operator.id)?.products.some((ref) => ref.id === product.id),
      );
      const covered: Set<string> = new Set(
        serving.flatMap((operator) => links.get(operator.id)?.areaCodes ?? []),
      );
      entry.products.push({
        id: product.id,
        code: product.code,
        name: product.name,
        operatorCount: serving.length,
        uncoveredAreaCodes: ALL_AREA_CODES.filter((code) => !covered.has(code)),
      });
    }
    return [...bySupplier.values()];
  }

  /** Produtos e DDDs de vários operadores, numa consulta para cada. */
  public async loadLinks(operatorIds: string[]): Promise<Map<string, OperatorLinks>> {
    const links: Map<string, OperatorLinks> = new Map(
      operatorIds.map((id) => [id, { products: [], areaCodes: [] }]),
    );
    if (operatorIds.length === 0) return links;

    const products: OperatorProduct[] = await this.em.find(
      OperatorProduct,
      { operator: { $in: operatorIds } },
      { populate: ['product'], orderBy: { product: { code: 'ASC' } } },
    );
    for (const link of products) {
      links.get(link.operator.id)?.products.push({
        id: link.product.id,
        code: link.product.code,
        name: link.product.name,
      });
    }

    const areaCodes: OperatorAreaCode[] = await this.em.find(
      OperatorAreaCode,
      { operator: { $in: operatorIds } },
      { orderBy: { areaCode: 'ASC' } },
    );
    for (const link of areaCodes) links.get(link.operator.id)?.areaCodes.push(link.areaCode);

    return links;
  }

  private async respond(operator: Operator): Promise<OperatorResponse> {
    const links: Map<string, OperatorLinks> = await this.loadLinks([operator.id]);
    return toOperatorResponse(operator, links.get(operator.id));
  }

  /** D01: só um operador padrão por banco. */
  private async clearDefault(em: EntityManager, supplierId: string, keepId: string): Promise<void> {
    await em.nativeUpdate(
      Operator,
      { supplier: supplierId, isDefault: true, id: { $ne: keepId } },
      { isDefault: false },
    );
  }

  /** F05: os produtos precisam ser do banco do operador. */
  private async resolveProducts(supplier: Supplier, productIds: string[]): Promise<Product[]> {
    const ids: string[] = [...new Set(productIds)];
    if (ids.length === 0) return [];
    const products: Product[] = await this.em.find(Product, {
      id: { $in: ids },
      supplier: supplier.id,
    });
    if (products.length !== ids.length) {
      throw new BadRequestException('Produto inexistente ou de outro banco.');
    }
    return products;
  }

  private async resolveSupplier(supplierId: string): Promise<Supplier> {
    const supplier = await this.supplierRepo.findOne({
      id: supplierId,
      isActive: true,
    });
    if (!supplier) {
      throw new BadRequestException('Fornecedor não encontrado ou inativo.');
    }
    return supplier;
  }

  private assertValidCpf(cpf: string): string {
    try {
      const document: Document = Document.create(cpf);
      if (!document.isCpf()) {
        throw new BadRequestException('cpf deve ser um CPF válido');
      }
      return document.value;
    } catch (error: unknown) {
      if (error instanceof InvalidDocumentException) {
        throw new BadRequestException('cpf deve ser um CPF válido');
      }
      throw error;
    }
  }

  private async assertUniqueCode(code: string): Promise<void> {
    const existing = await this.repo.findOne({ code });
    if (existing) {
      throw new ConflictException(`Operator code already in use: ${code}`);
    }
  }

  private async assertUniqueCpf(cpf: string): Promise<void> {
    const existing = await this.repo.findOne({ cpf });
    if (existing) {
      throw new ConflictException(`Operator CPF already in use: ${cpf}`);
    }
  }

  private async assertUniqueEmail(email: string): Promise<void> {
    const existing = await this.repo.findOne({ email });
    if (existing) {
      throw new ConflictException(`Operator email already in use: ${email}`);
    }
  }
}
