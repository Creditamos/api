import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import type { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException, Injectable } from '@nestjs/common';
import { Money } from '../../value-objects/money.vo';
import { Client } from '../clients/client.entity';
import { Operator } from '../operators/operator.entity';
import { Product } from '../products/product.entity';
import { CreditProposal } from './credit-proposal.entity';

@Injectable()
export class ProposalsService {
  public constructor(
    @InjectRepository(CreditProposal) private readonly repo: EntityRepository<CreditProposal>,
    @InjectRepository(Client) private readonly clientRepo: EntityRepository<Client>,
    @InjectRepository(Product) private readonly productRepo: EntityRepository<Product>,
    @InjectRepository(Operator) private readonly operatorRepo: EntityRepository<Operator>,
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
    const client = await this.clientRepo.findOne({ documentNumber, isActive: true });
    if (!client) {
      throw new BadRequestException('Cliente não encontrado para o CPF informado');
    }

    const product = await this.productRepo.findOne({ id: data.product_id });
    if (!product) throw new BadRequestException('Product not found');

    const money = Money.create(data.requested_amount);

    const proposal = CreditProposal.create({
      client,
      product,
      requestedAmount: money,
      status: data.status ?? 'PENDING',
    });

    if (data.operator_id) {
      const operator = await this.operatorRepo.findOne({ id: data.operator_id });
      if (operator) proposal.operator = operator;
    }

    await this.em.persist(proposal).flush();
    return proposal;
  }

  public async updateStatus(id: string, status: string): Promise<CreditProposal | null> {
    const proposal = await this.repo.findOne({ id });
    if (!proposal) return null;
    proposal.status = status;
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
