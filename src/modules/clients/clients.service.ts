import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Document } from '../../value-objects/document.vo';
import { ConsultationLog } from '../whatsapp/consultation-log.entity';
import { Client } from './client.entity';
import {
  type ClientNetworkResponse,
  toNetworkResponseList,
} from './dto/client-network-response.dto';
import {
  type ClientResponse,
  toClientResponse,
  toClientResponseList,
} from './dto/client-response.dto';

const FULL_DOCUMENT_LENGTH = 11;

@Injectable()
export class ClientsService {
  private readonly logger: Logger = new Logger(ClientsService.name);

  public constructor(
    @InjectRepository(Client) private readonly repo: EntityRepository<Client>,
    private readonly em: EntityManager,
  ) {}

  public async findAll(): Promise<ClientResponse[]> {
    const clients = await this.repo.find({ isActive: true });
    return toClientResponseList(clients);
  }

  public async findByDocument(documentNumber: string): Promise<ClientResponse | null> {
    if (documentNumber.replace(/\D/g, '').length >= FULL_DOCUMENT_LENGTH) {
      const client = await this.repo.findOne({ documentNumber, isActive: true });
      await this.logRestConsultation(documentNumber, client ? 'GRANTED' : 'NOT_FOUND');
      return client ? toClientResponse(client) : null;
    }
    return null;
  }

  public async findOne(id: string): Promise<ClientResponse | null> {
    const client = await this.repo.findOne({ id });
    return client ? toClientResponse(client) : null;
  }

  public async create(data: {
    headquarters_id?: string;
    master_agent_id?: string;
    category: string;
    subcategory?: string;
    person_type: string;
    document_number: string;
    name: string;
    phone?: string;
    bank_code?: string;
    agency?: string;
    account?: string;
    account_digit?: string;
    account_type?: 'CHECKING' | 'SAVINGS';
    front_document_url?: string;
    back_document_url?: string;
  }): Promise<ClientResponse> {
    const document = this.parseDocument(data.document_number);
    const client = Client.create({
      category: data.category,
      subcategory: data.subcategory,
      personType: data.person_type,
      documentNumber: document,
      name: data.name.trim().replace(/\s+/g, ' '),
      phone: data.phone?.replace(/\D/g, '') || undefined,
      bankCode: data.bank_code?.replace(/\D/g, '') || undefined,
      agency: data.agency?.replace(/\D/g, '') || undefined,
      account: data.account?.replace(/\D/g, '') || undefined,
      accountDigit: data.account_digit?.replace(/\D/g, '') || undefined,
      accountType: data.account_type,
      frontDocumentUrl: data.front_document_url,
      backDocumentUrl: data.back_document_url,
    });

    if (data.headquarters_id) {
      const hq = await this.repo.findOne({ id: data.headquarters_id });
      if (!hq) {
        throw new BadRequestException(`Headquarters not found: ${data.headquarters_id}`);
      }
      client.headquarters = hq;
    }

    if (data.master_agent_id) {
      const agent = await this.repo.findOne({ id: data.master_agent_id });
      if (!agent) {
        throw new BadRequestException(`Master agent not found: ${data.master_agent_id}`);
      }
      client.masterAgent = agent;
    }

    await this.em.persist(client).flush();
    return toClientResponse(client);
  }

  public async update(
    id: string,
    data: Partial<{
      headquarters_id: string;
      master_agent_id: string;
      category: string;
      subcategory: string;
      person_type: string;
      document_number: string;
      name: string;
      phone: string;
      bank_code: string;
      agency: string;
      account: string;
      account_digit: string;
      account_type: 'CHECKING' | 'SAVINGS';
      front_document_url: string;
      back_document_url: string;
      is_active: boolean;
    }>,
  ): Promise<ClientResponse | null> {
    const client = await this.repo.findOne({ id });
    if (!client) return null;

    if (data.category !== undefined) client.category = data.category;
    if (data.subcategory !== undefined) client.subcategory = data.subcategory;
    if (data.person_type !== undefined) client.personType = data.person_type;
    if (data.document_number !== undefined)
      client.documentNumber = this.parseDocument(data.document_number);
    if (data.name !== undefined) client.name = data.name.trim().replace(/\s+/g, ' ');
    if (data.phone !== undefined) client.phone = data.phone.replace(/\D/g, '') || undefined;
    if (data.bank_code !== undefined)
      client.bankCode = data.bank_code.replace(/\D/g, '') || undefined;
    if (data.agency !== undefined) client.agency = data.agency.replace(/\D/g, '') || undefined;
    if (data.account !== undefined) client.account = data.account.replace(/\D/g, '') || undefined;
    if (data.account_digit !== undefined)
      client.accountDigit = data.account_digit.replace(/\D/g, '') || undefined;
    if (data.account_type !== undefined) client.accountType = data.account_type;
    if (data.front_document_url !== undefined) client.frontDocumentUrl = data.front_document_url;
    if (data.back_document_url !== undefined) client.backDocumentUrl = data.back_document_url;
    if (data.is_active !== undefined) client.isActive = data.is_active;

    if (data.headquarters_id) {
      const hq = await this.repo.findOne({ id: data.headquarters_id });
      if (!hq) {
        throw new BadRequestException(`Headquarters not found: ${data.headquarters_id}`);
      }
      client.headquarters = hq;
    }

    if (data.master_agent_id) {
      const agent = await this.repo.findOne({ id: data.master_agent_id });
      if (!agent) {
        throw new BadRequestException(`Master agent not found: ${data.master_agent_id}`);
      }
      client.masterAgent = agent;
    }

    await this.em.persist(client).flush();
    return toClientResponse(client);
  }

  public async deactivate(id: string): Promise<boolean> {
    const client = await this.repo.findOne({ id });
    if (!client) return false;
    client.isActive = false;
    await this.em.persist(client).flush();
    return true;
  }

  /** Persiste as URLs geradas pelo upload multipart (frente/verso do documento). */
  public async attachKycDocuments(
    id: string,
    files: { frontDocumentUrl?: string; backDocumentUrl?: string },
  ): Promise<ClientResponse> {
    const client = await this.repo.findOne({ id });
    if (!client) throw new NotFoundException(`Client not found: ${id}`);
    if (files.frontDocumentUrl) client.frontDocumentUrl = files.frontDocumentUrl;
    if (files.backDocumentUrl) client.backDocumentUrl = files.backDocumentUrl;
    await this.em.persist(client).flush();
    return toClientResponse(client);
  }

  /** Sanitiza (só dígitos) e valida via Document.vo — garante CPF/CNPJ com dígito válido. */
  private parseDocument(input: string): string {
    try {
      return Document.create(input).value;
    } catch {
      throw new BadRequestException('document_number must be a valid CPF or CNPJ');
    }
  }

  public async getNetwork(): Promise<ClientNetworkResponse[]> {
    const clients = await this.repo.find(
      { isActive: true },
      { populate: ['headquarters', 'masterAgent'] },
    );
    return toNetworkResponseList(
      clients.map((c) => ({
        client_id: c.id,
        client_name: c.name,
        document_number: c.documentNumber,
        category: c.category,
        subcategory: c.subcategory ?? null,
        headquarters_name: c.headquarters?.name ?? null,
        master_agent_name: c.masterAgent?.name ?? null,
      })),
    );
  }

  private async logRestConsultation(
    documentNumber: string,
    outcome: ConsultationLog['outcome'],
  ): Promise<void> {
    try {
      const log = ConsultationLog.create({ documentNumber, outcome });
      await this.em.persist(log).flush();
    } catch (error) {
      this.logger.warn('Failed to persist consultation log', (error as Error).stack);
    }
  }
}
