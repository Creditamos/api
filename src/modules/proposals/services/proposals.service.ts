import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUIDv7 } from 'bun';
import { acceptanceUrl } from '../../../common/config/acceptance.config';
import { Money } from '../../../value-objects/money.vo';
import { ProposalStatus } from '../../../value-objects/proposal-status.vo';
import { aceite_message } from '../../bot-flow/messages/bot-messages';
import { toBrl } from '../../bot-flow/services/bot-flow.util';
import { buildProposalOutcomeNotifications } from '../../bot-flow/services/proposal-outcome.notifier';
import { Client } from '../../clients/entities/client.entity';
import { Operator } from '../../operators/entities/operator.entity';
import { Product } from '../../products/entities/product.entity';
import { CompanySupplier } from '../../suppliers/entities/company-supplier.entity';
import { Supplier } from '../../suppliers/supplier.entity';
import { WhatsappProvider } from '../../whatsapp/providers/whatsapp.provider';
import { type AssetType, CreditProposal } from '../entities/credit-proposal.entity';
import { PROPOSAL_EVENT_TYPES, ProposalEvent } from '../entities/proposal-event.entity';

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

    @InjectRepository(Supplier)
    private readonly supplierRepo: EntityRepository<Supplier>,

    @InjectRepository(Operator)
    private readonly operatorRepo: EntityRepository<Operator>,

    @InjectRepository(ProposalEvent)
    private readonly eventRepo: EntityRepository<ProposalEvent>,

    private readonly whatsappProvider: WhatsappProvider,

    private readonly em: EntityManager,
  ) {}

  public async findAll(): Promise<CreditProposal[]> {
    return this.repo.find({}, { populate: ['client', 'product', 'supplier', 'operator'] });
  }

  public async findByClientId(clientId: string): Promise<CreditProposal[]> {
    return this.repo.find({ client: clientId }, { populate: ['product', 'supplier', 'operator'] });
  }

  public async findByStatus(status: string): Promise<CreditProposal[]> {
    return this.repo.find({ status }, { populate: ['client', 'product', 'supplier', 'operator'] });
  }

  public async findOne(id: string): Promise<(CreditProposal & { events: ProposalEvent[] }) | null> {
    const proposal: CreditProposal | null = await this.repo.findOne(
      { id },
      { populate: ['client', 'product', 'supplier', 'operator'] },
    );

    if (!proposal) {
      return null;
    }

    const events: ProposalEvent[] = await this.eventRepo.find(
      { proposal: { id } },
      { orderBy: { createdAt: 'ASC' } },
    );

    return { ...proposal, events } as CreditProposal & { events: ProposalEvent[] };
  }

  public async create(data: {
    client_document: string;
    product_id?: string;
    operator_id?: string;
    requested_amount: number;
    status?: string;
    asset_type?: string;
    license_plate?: string;
    down_payment?: number;
    responsible_name?: string;
    responsible_cpf?: string;
    responsible_phone?: string;
    responsible_email?: string;
    acceptance_token?: string;
    accepted_term?: boolean;
  }): Promise<CreditProposal> {
    const documentNumber = data.client_document.replace(/\D/g, '');
    const client = await this.clientRepo.findOne(
      { documentNumber, isActive: true },
      { populate: ['headquarters', 'headquarters.headquarters'] },
    );
    if (!client) {
      throw new BadRequestException('Cliente não encontrado para o CPF informado');
    }

    if (!data.accepted_term) {
      throw new BadRequestException(
        'Você deve ler e concordar com o Termo de Aceite para prosseguir.',
      );
    }

    const directCompany: Client | undefined =
      client.personType === 'CORPORATE' ? client : client.headquarters;
    if (!directCompany?.isActive) {
      throw new BadRequestException('A empresa do cliente está inativa');
    }

    const product = data.product_id
      ? await this.productRepo.findOne({ id: data.product_id }, { populate: ['supplier'] })
      : null;
    if (data.product_id && !product) throw new BadRequestException('Product not found');

    if (product) {
      const companyIds = [directCompany.id];
      if (directCompany.headquarters?.id) {
        companyIds.push(directCompany.headquarters.id);
      }

      const binding = await this.companySupplierRepo.findOne({
        headquarters: { $in: companyIds },
        supplier: product.supplier.id,
        isActive: true,
      });
      if (!binding || !product.supplier.isActive) {
        throw new BadRequestException('Product not available for this company');
      }
    }

    const money = Money.create(data.requested_amount);
    const downPayment: Money | null =
      data.down_payment !== undefined ? Money.create(data.down_payment) : null;

    const proposal = CreditProposal.create({
      client,
      product: product ?? undefined,
      requestedAmount: money,
      downPayment: downPayment ?? undefined,
      status: ProposalStatus.create(data.status ?? 'PENDING').toString(),
      assetType: data.asset_type as AssetType | undefined,
      licensePlate: data.license_plate?.toUpperCase(),
      responsibleName: data.responsible_name,
      responsibleCpf: data.responsible_cpf?.replace(/\D/g, ''),
      responsiblePhone: data.responsible_phone,
      responsibleEmail: data.responsible_email?.toLowerCase(),
      acceptanceToken: data.acceptance_token,
      partnerAcceptedAt: data.accepted_term ? new Date() : undefined,
    });

    if (data.operator_id) {
      const operator = await this.operatorRepo.findOne({ id: data.operator_id });
      if (operator) proposal.operator = operator;
    }

    if (data.responsible_phone && !proposal.acceptanceToken) {
      proposal.acceptanceToken = randomUUIDv7();
    }

    await this.em.persist(proposal).flush();

    if (data.responsible_phone && proposal.acceptanceToken) {
      this.em.persist(
        ProposalEvent.create({
          proposal,
          type: PROPOSAL_EVENT_TYPES.ACCEPTANCE_SENT,
          payload: { channel: 'WHATSAPP', url: acceptanceUrl(proposal.acceptanceToken) },
        }),
      );
      await this.em.flush();

      await this.whatsappProvider.sendMessage(
        data.responsible_phone,
        aceite_message(
          data.responsible_name ?? 'Cliente',
          toBrl(data.requested_amount.toString()),
          acceptanceUrl(proposal.acceptanceToken),
        ),
      );
    }

    // Se a proposta foi enviada para outro fornecedor/banco, envia também para o Banco Creditamos (001)
    const creditamosSupplier = await this.supplierRepo.findOne({ code: '001', isActive: true });
    if (creditamosSupplier && proposal.supplier?.id !== creditamosSupplier.id) {
      const creditamosProduct = product
        ? await this.productRepo.findOne({
            supplier: creditamosSupplier,
            code: product.code,
            isActive: true,
          })
        : null;

      const creditamosOperators = await this.operatorRepo.find(
        { supplier: creditamosSupplier, isActive: true },
        { orderBy: { code: 'ASC' } },
      );

      let creditamosOp: Operator | undefined;
      if (creditamosOperators.length > 0) {
        const phone = data.responsible_phone ?? client.phone ?? '';
        const isInterior = phone.includes('19') || phone.includes('16') || phone.includes('17');
        creditamosOp = isInterior
          ? (creditamosOperators.find((op) => op.region?.includes('Interior')) ??
            creditamosOperators[0])
          : (creditamosOperators.find((op) => op.region?.includes('Capital')) ??
            creditamosOperators[0]);
      }

      const creditamosProposal = CreditProposal.create({
        client,
        product: creditamosProduct ?? undefined,
        supplier: creditamosSupplier,
        operator: creditamosOp,
        requestedAmount: money,
        downPayment: downPayment ?? undefined,
        status: proposal.status,
        assetType: data.asset_type as AssetType | undefined,
        licensePlate: data.license_plate?.toUpperCase(),
        responsibleName: data.responsible_name,
        responsibleCpf: data.responsible_cpf?.replace(/\D/g, ''),
        responsiblePhone: data.responsible_phone,
        responsibleEmail: data.responsible_email?.toLowerCase(),
        acceptanceToken: randomUUIDv7(),
        partnerAcceptedAt: data.accepted_term ? new Date() : undefined,
      });

      this.em.persist(creditamosProposal);
      await this.em.flush();
    }

    return proposal;
  }

  public async updateOperator(
    id: string,
    operatorId: string | null,
  ): Promise<CreditProposal | null> {
    const proposal = await this.repo.findOne(
      { id },
      { populate: ['client', 'product', 'supplier', 'operator'] },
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

  public async updateSupplier(
    id: string,
    supplierId: string | null,
  ): Promise<CreditProposal | null> {
    const proposal = await this.repo.findOne(
      { id },
      { populate: ['client', 'product', 'supplier', 'operator'] },
    );
    if (!proposal) return null;

    if (supplierId === null) {
      proposal.supplier = undefined;
    } else {
      const supplier = await this.supplierRepo.findOne({ id: supplierId, isActive: true });
      if (!supplier) {
        throw new BadRequestException('Fornecedor não encontrado ou inativo');
      }
      proposal.supplier = supplier;
    }

    proposal.updatedAt = new Date();
    await this.em.persist(proposal).flush();
    return proposal;
  }

  public async updateStatus(id: string, status: string): Promise<CreditProposal | null> {
    const proposal = await this.repo.findOne(
      { id },
      { populate: ['client', 'client.masterAgent'] },
    );
    if (!proposal) return null;
    const current: ProposalStatus = ProposalStatus.create(proposal.status);
    const next: ProposalStatus = current.transitionTo(ProposalStatus.create(status).value);
    proposal.status = next.toString();
    proposal.updatedAt = new Date();
    await this.em.persist(proposal).flush();

    for (const notification of buildProposalOutcomeNotifications(proposal)) {
      await this.whatsappProvider.sendMessage(notification.phone, notification.text);
    }

    return proposal;
  }

  public async delete(id: string): Promise<boolean> {
    const proposal = await this.repo.findOne({ id });
    if (!proposal) return false;
    await this.em.remove(proposal).flush();
    return true;
  }
}
