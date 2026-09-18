import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException, Injectable } from '@nestjs/common';
import { Money } from '../../../value-objects/money.vo';
import { ProposalStatus } from '../../../value-objects/proposal-status.vo';
import { Client } from '../../clients/entities/client.entity';
import { Operator } from '../../operators/entities/operator.entity';
import { Product } from '../../products/entities/product.entity';
import { CompanySupplier } from '../../suppliers/entities/company-supplier.entity';
import { CreditProposal } from '../entities/credit-proposal.entity';

@Injectable()
export class ProposalsService {
  public constructor(
    @InjectRepository(CreditProposal)
    private readonly repo: EntityRepository<CreditProposal>,

    @InjectRepository(Client)
    private readonly clientRepo: EntityRepository<Client>,

    @InjectRepository(Product)
    private readonly productRepo: EntityRepository<Product>,

    @InjectRepository(CompanySupplier)
    private readonly companySupplierRepo: EntityRepository<CompanySupplier>,

    @InjectRepository(Operator)
    private readonly operatorRepo: EntityRepository<Operator>,

    private readonly em: EntityManager,
  ) {}

  public async findAll(): Promise<CreditProposal[]> {
    return this.repo.find({}, { populate: ['client', 'product', 'operator'] });
  }

  public async findByClientId(clientId: string): Promise<CreditProposal[]> {
    return this.repo.find({ client: clientId }, { populate: ['product', 'operator'] });
  }

  public async findByStatus(status: string): Promise<CreditProposal[]> {
    return this.repo.find({ status }, { populate: ['client', 'product', 'operator'] });
  }

  public async findOne(id: string): Promise<CreditProposal | null> {
    return this.repo.findOne({ id }, { populate: ['client', 'product', 'operator'] });
  }

  public async create(data: {
    client_document: string;
    product_id: string;
    operator_id?: string;
    requested_amount: number;
    status?: string;
  }): Promise<CreditProposal> {
    const documentNumber = data.client_document.replace(/\D/g, '');
    const client = await this.clientRepo.findOne(
      { documentNumber, isActive: true },
      { populate: ['headquarters'] },
    );
    if (!client) {
      throw new BadRequestException('Cliente não encontrado para o CPF informado');
    }

    const headquarters: Client | undefined = client.headquarters;
    if (!headquarters?.isActive) {
      throw new BadRequestException('A empresa do cliente está inativa');
    }

    const product = await this.productRepo.findOne(
      { id: data.product_id },
      { populate: ['supplier'] },
    );
    if (!product) throw new BadRequestException('Product not found');

    const binding = await this.companySupplierRepo.findOne({
      headquarters: headquarters.id,
      supplier: product.supplier.id,
      isActive: true,
    });
    if (!binding || !product.supplier.isActive) {
      throw new BadRequestException('Product not available for this company');
    }

    const money = Money.create(data.requested_amount);

    const proposal = CreditProposal.create({
      client,
      product,
      requestedAmount: money,
      status: ProposalStatus.create(data.status ?? 'PENDING').toString(),
    });

    if (data.operator_id) {
      const operator = await this.operatorRepo.findOne({ id: data.operator_id });
      if (operator) proposal.operator = operator;
    }

    await this.em.persist(proposal).flush();
    return proposal;
  }

  public async updateOperator(
    id: string,
    operatorId: string | null,
  ): Promise<CreditProposal | null> {
    const proposal = await this.repo.findOne(
      { id },
      { populate: ['client', 'product', 'operator'] },
    );
    if (!proposal) return null;

    if (operatorId === null) {
      proposal.operator = null as unknown as Operator;
    } else {
      const operator = await this.operatorRepo.findOne({ id: operatorId, isActive: true });
      if (!operator) {
        throw new BadRequestException('Operador não encontrado ou inativo');
      }
      proposal.operator = operator;
    }

    proposal.updatedAt = new Date();
    await this.em.persist(proposal).flush();
    return proposal;
  }

  public async updateStatus(id: string, status: string): Promise<CreditProposal | null> {
    const proposal = await this.repo.findOne({ id });
    if (!proposal) return null;
    const current: ProposalStatus = ProposalStatus.create(proposal.status);
    const next: ProposalStatus = current.transitionTo(ProposalStatus.create(status).value);
    proposal.status = next.toString();
    proposal.updatedAt = new Date();
    await this.em.persist(proposal).flush();
    return proposal;
  }

  public async delete(id: string): Promise<boolean> {
    const proposal = await this.repo.findOne({ id });
    if (!proposal) return false;
    await this.em.remove(proposal).flush();
    return true;
  }
}
