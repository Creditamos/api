import type { EntityRepository } from '@mikro-orm/core';
import { wrap } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUIDv7 } from 'bun';
import { acceptanceUrl } from '../../../common/config/acceptance.config';
import { Money } from '../../../value-objects/money.vo';
import { ProposalStatus } from '../../../value-objects/proposal-status.vo';
import { BotMessage } from '../../bot-flow/entities/bot-message.entity';
import { PartnerTermAcceptance } from '../../bot-flow/entities/partner-term-acceptance.entity';
import { aceite_message } from '../../bot-flow/messages/bot-messages';
import { toBrl } from '../../bot-flow/services/bot-flow.util';
import { Client } from '../../clients/entities/client.entity';
import { ClientsService } from '../../clients/services/clients.service';
import { Operator } from '../../operators/entities/operator.entity';
import { Product } from '../../products/entities/product.entity';
import { StorageService, type UploadedKycFile } from '../../storage/storage.service';
import { CompanySupplier } from '../../suppliers/entities/company-supplier.entity';
import { Supplier } from '../../suppliers/supplier.entity';
import { WhatsappProvider } from '../../whatsapp/providers/whatsapp.provider';
import type { NewProposalClientDto } from '../dto/create-proposal.dto';
import { type AssetType, CreditProposal } from '../entities/credit-proposal.entity';
import { PROPOSAL_EVENT_TYPES, ProposalEvent } from '../entities/proposal-event.entity';
import {
  issueOperatorTerm,
  OPERATOR_TERM_OPEN_STATUSES,
  operatorTermStates,
  revokePendingOperatorTerms,
} from '../operator-terms/operator-terms';
import { OperatorAssignmentService } from './operator-assignment.service';

type NewProposalClient = Pick<
  NewProposalClientDto,
  'name' | 'phone' | 'headquarters_id' | 'class_id' | 'subclass_id'
>;

/** F09: uma mensagem da conversa da indicação (bot) ou um aviso de etapa (F16). */
export interface ConversationMessage {
  id: string;
  at: string;
  direction: 'IN' | 'OUT';
  phone: string;
  text: string;
  /** `bot`: conversa com o parceiro; `notice`: aviso de etapa ao parceiro ou ao cliente. */
  kind: 'bot' | 'notice';
  to?: 'partner' | 'client';
}

export interface DashboardSummary {
  proposals: number;
  pending: number;
  totalClients: number;
  activeClients: number;
  approvedCount: number;
  /** Decimal em texto (ex.: "5000.00"), como `requestedAmount`. */
  approvedLimit: string;
}

/**
 * P19: status que contam como "Pendências" no Painel. Segue a doc de negócio: "pendência" é a
 * decisão `03` do operador, que leva a `PENDING_INFO` (doc 03, seção 4), e a aba "Pendentes"
 * do Painel mostra só `PENDING_INFO` (doc 10, Painel).
 */
export const DASHBOARD_PENDING_STATUSES = ['PENDING_INFO'] as const;

/**
 * Lê o filtro `?status=` da lista. Aceita um status ou vários separados por vírgula
 * (ex.: `PENDING,REVIEW`), para as abas que juntam estados (doc 10, Painel).
 */
export function parseStatusFilter(status?: string): string[] | undefined {
  const statuses = (status ?? '')
    .split(',')
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);
  return statuses.length > 0 ? [...new Set(statuses)] : undefined;
}

/**
 * Detalhe e aba Propostas do cliente (F04): além do básico, o parceiro que
 * indicou e o representante vinculado a ele (ou ao cliente, sem parceiro).
 */
const PROPOSAL_DETAIL_POPULATE = [
  'client',
  'client.masterAgent',
  'product',
  'productSubclass',
  'supplier',
  'operator',
  'partner',
  'partner.masterAgent',
] as const;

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

    private readonly clientsService: ClientsService,

    private readonly em: EntityManager,

    private readonly assignment: OperatorAssignmentService,

    private readonly storage: StorageService,
  ) {}

  /**
   * F24: o operador anexa a cotação (PDF) do Seguro Saúde. Uma cotação nova
   * substitui a anterior na proposta; o histórico guarda cada envio.
   */
  public async attachQuoteDocument(
    id: string,
    file: UploadedKycFile,
    actor: string,
  ): Promise<{ name: string; at: string } | null> {
    const proposal: CreditProposal | null = await this.repo.findOne({ id });
    if (!proposal) return null;
    if (!proposal.healthQuote) {
      throw new BadRequestException('Só o Seguro Saúde tem cotação anexada.');
    }
    const stored = await this.storage.saveProposalDocument(file, proposal.id);
    const name: string =
      (file.originalname ?? '')
        .replace(/[^\p{L}\p{N} ._()-]/gu, '')
        .trim()
        .slice(0, 200) || 'cotacao.pdf';
    proposal.quoteDocumentKey = stored.key;
    proposal.quoteDocumentName = name;
    proposal.quoteDocumentAt = new Date();
    proposal.updatedAt = new Date();
    this.em.persist(
      ProposalEvent.create({
        proposal,
        type: PROPOSAL_EVENT_TYPES.QUOTE_DOCUMENT_ATTACHED,
        payload: { name, size: stored.size, actor },
      }),
    );
    await this.em.persist(proposal).flush();
    return { name, at: proposal.quoteDocumentAt.toISOString() };
  }

  /** F24: PDF da cotação anexada, ou null se não houver. */
  public async quoteDocument(id: string): Promise<{ name: string; bytes: Uint8Array } | null> {
    const proposal: CreditProposal | null = await this.repo.findOne({ id });
    if (!proposal?.quoteDocumentKey) return null;
    const bytes: Uint8Array = await this.storage.readProposalDocument(
      proposal.quoteDocumentKey,
      proposal.id,
    );
    return { name: proposal.quoteDocumentName ?? 'cotacao.pdf', bytes };
  }

  /** F52: um arquivo do documento do veículo, ou null se não houver. */
  public async vehicleDocument(
    id: string,
    index: number,
  ): Promise<{ name: string; mimeType: string; bytes: Uint8Array } | null> {
    const proposal: CreditProposal | null = await this.repo.findOne({ id });
    const document = proposal?.vehicleDocuments?.[index];
    if (!proposal || !document) return null;
    return {
      name: document.name,
      mimeType: document.mimeType,
      bytes: await this.storage.readProposalDocument(document.key, proposal.id),
    };
  }

  /**
   * Lista as propostas da mais nova para a mais antiga. `status` e `limit` são opcionais
   * (o Painel usa `limit=6` para "Propostas recentes" sem baixar a lista inteira).
   */
  public async findAll(
    options: { status?: string; limit?: number } = {},
  ): Promise<CreditProposal[]> {
    const statuses = parseStatusFilter(options.status);
    // Mais nova primeiro: o Painel usa esta ordem em "Propostas recentes" (P19).
    const proposals: CreditProposal[] = await this.repo.find(
      statuses ? { status: { $in: statuses } } : {},
      {
        populate: ['client', 'product', 'productSubclass', 'supplier', 'operator'],
        orderBy: { createdAt: 'DESC' },
        limit: options.limit,
      },
    );
    // F21: termo do operador atual (o painel destaca o que passou de 24 h).
    const terms = await operatorTermStates(this.em, proposals);
    return proposals.map(
      (proposal) =>
        // Serializa como antes (relações não carregadas saem só com o id).
        ({
          ...wrap(proposal).toObject(),
          operatorTerm: terms.get(proposal.id) ?? null,
        }) as unknown as CreditProposal,
    );
  }

  /**
   * Totais dos cards do Painel calculados no banco (COUNT/SUM), sem carregar listas.
   * Regras (P19, pelas docs de negócio 03 e 10):
   * - "Pendências" = propostas em `PENDING_INFO` (pendência aberta pelo operador ou pela
   *   pré-análise, esperando informações);
   * - "Limite aprovado" = soma do limite pré-aprovado pelo banco (`pre_approved_limit`) das
   *   propostas `APPROVED`. Quando a proposta foi aprovada direto pelo painel, sem pré-análise,
   *   não há limite do banco e vale o valor solicitado.
   */
  public async getDashboardSummary(): Promise<DashboardSummary> {
    const [proposals, pending, totalClients, activeClients, approvedRows] = await Promise.all([
      this.repo.count({}),
      this.repo.count({ status: { $in: [...DASHBOARD_PENDING_STATUSES] } }),
      this.clientRepo.count({}),
      this.clientRepo.count({ isActive: true }),
      this.em
        .getConnection()
        .execute<{ count: string; total: string }[]>(
          "select count(*) as count, coalesce(sum(coalesce(approved_amount, pre_approved_limit, requested_amount)), 0) as total from credit_proposals where status in ('APPROVED', 'CONTRACT_SENT', 'CREDIT_RELEASED')",
        ),
    ]);

    return {
      proposals,
      pending,
      totalClients,
      activeClients,
      approvedCount: Number(approvedRows[0]?.count ?? 0),
      approvedLimit: String(approvedRows[0]?.total ?? '0'),
    };
  }

  public async findByClientId(clientId: string): Promise<CreditProposal[]> {
    // F04: parceiro que indicou e o representante dele, para a aba Propostas do cliente.
    return this.repo.find({ client: clientId }, { populate: [...PROPOSAL_DETAIL_POPULATE] });
  }

  public async findByStatus(status: string): Promise<CreditProposal[]> {
    return this.repo.find(
      { status },
      { populate: ['client', 'product', 'productSubclass', 'supplier', 'operator'] },
    );
  }

  public async findOne(id: string): Promise<(CreditProposal & { events: ProposalEvent[] }) | null> {
    const proposal: CreditProposal | null = await this.repo.findOne(
      { id },
      { populate: [...PROPOSAL_DETAIL_POPULATE] },
    );

    if (!proposal) {
      return null;
    }

    const events: ProposalEvent[] = await this.eventRepo.find(
      { proposal: { id } },
      { orderBy: { createdAt: 'ASC' } },
    );

    const terms = await operatorTermStates(this.em, [proposal]);
    return {
      ...proposal,
      events,
      operatorTerm: terms.get(proposal.id) ?? null,
    } as unknown as CreditProposal & {
      events: ProposalEvent[];
    };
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
    new_client?: NewProposalClient;
  }): Promise<CreditProposal> {
    if (!data.accepted_term) {
      throw new BadRequestException(
        'Você deve ler e concordar com o Termo de Aceite para prosseguir.',
      );
    }

    // Cliente (novo ou existente), validações e proposta na mesma transação: se qualquer
    // passo falhar, nada é gravado — inclusive o cliente cadastrado por `new_client`.
    const proposal: CreditProposal = await this.em.transactional(async () => {
      const client: Client = await this.resolveClient(data.client_document, data.new_client);

      // PF pode ter proposta sem empresa vinculada. Quando há empresa (PJ, ou PF com
      // matriz), ela precisa estar ativa e o produto, liberado para ela.
      const company: Client | undefined =
        client.personType === 'CORPORATE' ? client : client.headquarters;
      if (company && !company.isActive) {
        throw new BadRequestException('A empresa do cliente está inativa');
      }

      const product = data.product_id
        ? await this.productRepo.findOne({ id: data.product_id }, { populate: ['supplier'] })
        : null;
      if (data.product_id && !product) throw new BadRequestException('Product not found');

      if (product) {
        if (!product.supplier.isActive) {
          throw new BadRequestException('Product not available for this company');
        }

        if (company) {
          const companyIds = [company.id];
          if (company.headquarters?.id) {
            companyIds.push(company.headquarters.id);
          }

          const binding = await this.companySupplierRepo.findOne({
            headquarters: { $in: companyIds },
            supplier: product.supplier.id,
            isActive: true,
          });
          if (!binding) {
            throw new BadRequestException('Product not available for this company');
          }
        } else if (!product.clientTypes.includes('INDIVIDUAL')) {
          // PF sem empresa: não há vínculo empresa↔fornecedor; basta o produto atender PF.
          throw new BadRequestException('Produto não disponível para pessoa física');
        }
      }

      const money = Money.create(data.requested_amount);
      const downPayment: Money | null =
        data.down_payment !== undefined ? Money.create(data.down_payment) : null;

      const created = CreditProposal.create({
        client,
        product: product ?? undefined,
        requestedAmount: money,
        downPayment: downPayment ?? undefined,
        // F39: com o WhatsApp do responsável, o link de aceite vai junto, então
        // a proposta nasce aguardando o aceite. Em PENDING a página de aceite
        // recusava a decisão ("Solicitação já registrada").
        status: ProposalStatus.create(
          data.status ?? (data.responsible_phone ? 'AWAITING_ACCEPTANCE' : 'PENDING'),
        ).toString(),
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
        if (operator) created.operator = operator;
      }

      if (data.responsible_phone && !created.acceptanceToken) {
        created.acceptanceToken = randomUUIDv7();
      }

      this.em.persist(created);

      if (data.responsible_phone && created.acceptanceToken) {
        this.em.persist(
          ProposalEvent.create({
            proposal: created,
            type: PROPOSAL_EVENT_TYPES.ACCEPTANCE_SENT,
            payload: { channel: 'WHATSAPP', url: acceptanceUrl(created.acceptanceToken) },
          }),
        );
      }

      await this.em.flush();
      return created;
    });

    // Mensagem enviada só depois do commit: não avisa o cliente de uma proposta desfeita.
    if (data.responsible_phone && proposal.acceptanceToken) {
      await this.whatsappProvider.sendMessage(
        data.responsible_phone,
        aceite_message({
          clientName: data.responsible_name ?? 'Cliente',
          productName: proposal.product?.name,
          value: toBrl(data.requested_amount.toString()),
          url: acceptanceUrl(proposal.acceptanceToken),
        }),
      );
    }

    return proposal;
  }

  /**
   * Busca o cliente ativo pelo documento. Se não existir e `newClient` vier preenchido,
   * cadastra o cliente (deve ser chamado dentro da transação da proposta).
   */
  private async resolveClient(document: string, newClient?: NewProposalClient): Promise<Client> {
    const documentNumber = document.replace(/\D/g, '');
    const populate = ['headquarters', 'headquarters.headquarters'] as const;

    const existing = await this.clientRepo.findOne({ documentNumber }, { populate });
    if (existing) {
      if (!existing.isActive) throw new BadRequestException('O cliente está inativo');
      return existing;
    }

    if (!newClient) {
      throw new BadRequestException('Cliente não encontrado para o CPF informado');
    }

    const created = await this.clientsService.create({
      person_type: documentNumber.length === 14 ? 'CORPORATE' : 'INDIVIDUAL',
      document_number: documentNumber,
      name: newClient.name,
      phone: newClient.phone,
      headquarters_id: newClient.headquarters_id,
      class_id: newClient.class_id,
      subclass_id: newClient.subclass_id,
    });

    return this.clientRepo.findOneOrFail({ id: created.id }, { populate });
  }

  public async updateOperator(
    id: string,
    operatorId: string | null,
  ): Promise<CreditProposal | null> {
    const proposal = await this.repo.findOne(
      { id },
      { populate: ['client', 'product', 'productSubclass', 'supplier', 'operator'] },
    );
    if (!proposal) return null;

    const previous: string | undefined = proposal.operator?.id;
    let notice: { phone: string; text: string } | null = null;
    if (operatorId === null) {
      proposal.operator = null as unknown as Operator;
      await revokePendingOperatorTerms(this.em, proposal.id);
    } else {
      const operator = await this.operatorRepo.findOne({ id: operatorId, isActive: true });
      if (!operator) {
        throw new BadRequestException('Operador não encontrado ou inativo');
      }
      proposal.operator = operator;
      // F21: o novo operador assina o termo dele antes de ver os dados.
      if (previous !== operator.id && OPERATOR_TERM_OPEN_STATUSES.includes(proposal.status)) {
        const issue = await issueOperatorTerm(this.em, proposal, operator, { revokeOthers: true });
        notice = issue.message;
      }
    }

    proposal.updatedAt = new Date();
    await this.em.persist(proposal).flush();
    if (notice) await this.assignment.notify(notice);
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

  public async updateStatus(
    id: string,
    status: string,
    actor?: string,
    input: { approvedAmount?: number; documents?: string } = {},
  ): Promise<CreditProposal | null> {
    const proposal = await this.repo.findOne(
      { id },
      { populate: ['client', 'client.masterAgent'] },
    );
    if (!proposal) return null;
    const target: ProposalStatus = ProposalStatus.create(status);

    if (target.isSubmitted()) {
      // F27: devolvida para "Enviada", a proposta segue direto para o operador.
      proposal.status = ProposalStatus.create(proposal.status)
        .transitionTo(target.value)
        .toString();
      proposal.updatedAt = new Date();
      await this.em.persist(proposal).flush();
      await this.assignment.forwardById(proposal.id);
    } else {
      // F16: etapa da análise, com os avisos ao parceiro e ao cliente.
      await this.assignment.advanceStage(proposal.id, target.value, {
        approvedAmount: input.approvedAmount,
        documents: input.documents,
        actor,
      });
    }

    await this.em.refresh(proposal);
    return proposal;
  }

  /**
   * F09: conversa guardada da proposta: as mensagens com o parceiro na
   * indicação (ligadas pelo termo do parceiro) e os avisos de cada etapa.
   */
  public async conversation(id: string): Promise<ConversationMessage[] | null> {
    const proposal: CreditProposal | null = await this.repo.findOne({ id });
    if (!proposal) return null;

    const terms: PartnerTermAcceptance[] = await this.em.find(PartnerTermAcceptance, {
      proposal: id,
    });
    const messages: BotMessage[] =
      terms.length > 0
        ? await this.em.find(
            BotMessage,
            { partnerTerm: { $in: terms.map((term) => term.id) } },
            { orderBy: { createdAt: 'ASC', id: 'ASC' } },
          )
        : [];
    const notices: ProposalEvent[] = await this.eventRepo.find(
      { proposal: { id }, type: PROPOSAL_EVENT_TYPES.NOTICE_SENT },
      { orderBy: { createdAt: 'ASC' } },
    );

    const items: ConversationMessage[] = [
      ...messages.map((message) => ({
        id: message.id,
        at: message.createdAt.toISOString(),
        direction: message.direction,
        phone: message.phone,
        text: message.text,
        kind: 'bot' as const,
      })),
      ...notices.map((event) => ({
        id: event.id,
        at: event.createdAt.toISOString(),
        direction: 'OUT' as const,
        phone: String(event.payload?.phone ?? ''),
        text: String(event.payload?.text ?? ''),
        kind: 'notice' as const,
        to: event.payload?.to === 'partner' ? ('partner' as const) : ('client' as const),
      })),
    ];
    return items.sort((a, b) => a.at.localeCompare(b.at));
  }

  public async delete(id: string): Promise<boolean> {
    const proposal = await this.repo.findOne({ id });
    if (!proposal) return false;
    await this.em.remove(proposal).flush();
    return true;
  }
}
