import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { InvalidDocumentException } from '../../../errors/invalid-document.exception';
import { Document } from '../../../value-objects/document.vo';
import { Supplier } from '../../suppliers/supplier.entity';
import type { CreateOperatorDto, UpdateOperatorDto } from '../dto/operator.dto';
import {
  type OperatorResponse,
  toOperatorResponse,
  toOperatorResponseList,
} from '../dto/operator-response.dto';
import { Operator } from '../entities/operator.entity';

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

  public async findAll(active?: boolean): Promise<OperatorResponse[]> {
    const operators = await this.repo.find(active === undefined ? {} : { isActive: active }, {
      populate: ['supplier'],
      orderBy: { fullName: 'ASC' },
    });

    return toOperatorResponseList(operators);
  }

  public async findOne(id: string): Promise<OperatorResponse | null> {
    const operator = await this.repo.findOne({ id }, { populate: ['supplier'] });
    return operator ? toOperatorResponse(operator) : null;
  }

  public async create(data: CreateOperatorDto): Promise<OperatorResponse> {
    const code: string = data.code.trim();
    const fullName: string = data.full_name.trim();
    const cpf: string = this.assertValidCpf(data.cpf);

    await this.assertUniqueCode(code);
    await this.assertUniqueCpf(cpf);
    if (data.email) await this.assertUniqueEmail(data.email.trim().toLowerCase());

    const supplier = await this.resolveSupplier(data.supplier_id);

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

    await this.em.persist(operator).flush();
    await this.repo.populate(operator, ['supplier']);
    return toOperatorResponse(operator);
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
    if (data.supplier_id !== undefined && data.supplier_id !== operator.supplier?.id) {
      operator.supplier = await this.resolveSupplier(data.supplier_id);
    }
    if (data.is_active !== undefined) operator.isActive = data.is_active;

    await this.em.persist(operator).flush();
    await this.repo.populate(operator, ['supplier']);
    return toOperatorResponse(operator);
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
