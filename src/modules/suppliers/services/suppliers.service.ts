import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Supplier } from '../supplier.entity';
import { SupplierClass } from '../entities/supplier-class.entity';
import { SupplierSubclass } from '../entities/supplier-subclass.entity';
import type { CreateSupplierDto, UpdateSupplierDto } from '../dto/supplier.dto';
import {
  type SupplierClassResponse,
  type SupplierResponse,
  toSupplierClassResponse,
  toSupplierResponse,
  toSupplierResponseList,
} from '../dto/supplier-response.dto';

interface ResolvedClassification {
  supplierClass?: SupplierClass | null;
  subclass?: SupplierSubclass | null;
}

@Injectable()
export class SuppliersService {
  public constructor(
    @InjectRepository(Supplier) private readonly repo: EntityRepository<Supplier>,
    @InjectRepository(SupplierClass)
    private readonly classRepo: EntityRepository<SupplierClass>,
    @InjectRepository(SupplierSubclass)
    private readonly subclassRepo: EntityRepository<SupplierSubclass>,
    private readonly em: EntityManager,
  ) {}

  public async findAll(): Promise<SupplierResponse[]> {
    const suppliers = await this.repo.find(
      { isActive: true },
      { populate: ['class', 'subclass'], orderBy: { name: 'ASC' } },
    );
    return toSupplierResponseList(suppliers);
  }

  public async findOne(id: string): Promise<SupplierResponse | null> {
    const supplier = await this.repo.findOne(
      { id },
      { populate: ['class', 'subclass'] },
    );
    return supplier ? toSupplierResponse(supplier) : null;
  }

  public async create(data: CreateSupplierDto): Promise<SupplierResponse> {
    await this.assertUniqueCode(data.code);

    const classification = await this.resolveClassifications(data);

    const supplier = Supplier.create({
      code: data.code.trim(),
      name: data.name.trim(),
      class: classification.supplierClass ?? undefined,
      subclass: classification.subclass ?? undefined,
    });

    await this.em.persist(supplier).flush();
    await this.repo.populate(supplier, ['class', 'subclass']);
    return toSupplierResponse(supplier);
  }

  public async update(id: string, data: UpdateSupplierDto): Promise<SupplierResponse | null> {
    const supplier = await this.repo.findOne(
      { id },
      { populate: ['class', 'subclass'] },
    );
    if (!supplier) return null;

    if (data.code !== undefined && data.code !== supplier.code) {
      await this.assertUniqueCode(data.code);
      supplier.code = data.code.trim();
    }
    if (data.name !== undefined) supplier.name = data.name.trim();
    if (data.is_active !== undefined) supplier.isActive = data.is_active;

    if (data.class_id !== undefined || data.subclass_id !== undefined) {
      const classification = await this.resolveClassifications(data);
      if (classification.supplierClass !== undefined) {
        supplier.class = classification.supplierClass ?? undefined;
      }
      if (classification.subclass !== undefined) {
        supplier.subclass = classification.subclass ?? undefined;
      }
    }

    await this.em.persist(supplier).flush();
    await this.repo.populate(supplier, ['class', 'subclass']);
    return toSupplierResponse(supplier);
  }

  public async deactivate(id: string): Promise<boolean> {
    const supplier = await this.repo.findOne({ id });
    if (!supplier) return false;
    supplier.isActive = false;
    await this.em.persist(supplier).flush();
    return true;
  }

  public async getClasses(): Promise<SupplierClassResponse[]> {
    const classes = await this.classRepo.find(
      { isActive: true },
      { populate: ['subclasses'], orderBy: { code: 'ASC' } },
    );

    return classes.map((supplierClass) =>
      toSupplierClassResponse(
        supplierClass,
        supplierClass.subclasses
          .getItems()
          .filter((subclass) => subclass.isActive)
          .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
      ),
    );
  }

  private async assertUniqueCode(code: string): Promise<void> {
    const normalized = code.trim();
    const existing = await this.repo.findOne({ code: normalized });
    if (existing) {
      throw new ConflictException(`Supplier code already in use: ${normalized}`);
    }
  }

  private async resolveClassifications(
    data: UpdateSupplierDto,
  ): Promise<ResolvedClassification> {
    const result: ResolvedClassification = {};

    if (data.class_id !== undefined) {
      const supplierClass = data.class_id
        ? await this.classRepo.findOne({ id: data.class_id, isActive: true })
        : null;
      if (data.class_id && !supplierClass) {
        throw new BadRequestException(`Supplier class not found: ${data.class_id}`);
      }
      result.supplierClass = supplierClass;
    }

    if (data.subclass_id !== undefined) {
      const subclass = data.subclass_id
        ? await this.subclassRepo.findOne({
            id: data.subclass_id,
            isActive: true,
          })
        : null;
      if (data.subclass_id && !subclass) {
        throw new BadRequestException(`Supplier subclass not found: ${data.subclass_id}`);
      }
      const resolvedClass = result.supplierClass;
      if (
        subclass &&
        resolvedClass &&
        subclass.class.id !== resolvedClass.id
      ) {
        throw new BadRequestException(
          `Supplier subclass ${subclass.code} does not belong to the informed class`,
        );
      }
      result.subclass = subclass;
    }

    return result;
  }
}