import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable } from '@nestjs/common';
import { Operator } from '../entities/operator.entity';

export interface OperatorListItem {
  id: string;
  supplier: string | null;
  code: string;
  fullName: string;
  cpf: string;
  email: string | null;
  isActive: boolean;
  createdAt: string;
}

@Injectable()
export class OperatorsService {
  public constructor(
    @InjectRepository(Operator) private readonly repo: EntityRepository<Operator>,
  ) {}

  public async findAll(): Promise<OperatorListItem[]> {
    const operators = await this.repo.find({ isActive: true }, { populate: ['supplier'] });

    return operators.map((operator) => ({
      id: operator.id,
      supplier: operator.supplier?.name ?? null,
      code: operator.code,
      fullName: operator.fullName,
      cpf: operator.cpf,
      email: operator.email ?? null,
      isActive: operator.isActive,
      createdAt: operator.createdAt.toISOString(),
    }));
  }
}
