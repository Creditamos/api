import type { EntityRepository, FilterQuery } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Document } from '../../../value-objects/document.vo';
import { ConsultationLog } from '../../whatsapp/entities/consultation-log.entity';
import {
  type ClientClassificationsResponse,
  type ClientClassResponse,
  type ClientGroupResponse,
  type ClientSubclassResponse,
  type ClientSubgroupResponse,
} from '../dto/client-classification-response.dto';
import {
  type ClientNetworkResponse,
  toNetworkResponseList,
} from '../dto/client-network-response.dto';
import {
  type ClientResponse,
  toClientResponse,
  toClientResponseList,
} from '../dto/client-response.dto';
import { Client } from '../entities/client.entity';
import { ClientClass, type ClientPersonType } from '../entities/client-class.entity';
import { ClientGroup } from '../entities/client-group.entity';
import { ClientSubclass } from '../entities/client-subclass.entity';
import { ClientSubgroup } from '../entities/client-subgroup.entity';
import { nextClientCode } from '../utils/client-code.util';

const FULL_DOCUMENT_LENGTH = 11;
const COMPANY_SEARCH_MAX = 20;

export interface CompanyOption {
  id: string;
  name: string;
  documentNumber: string;
}

/** Escapa `%`, `_` e `\` para usar o texto do usuário dentro de um LIKE. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}
const CLIENT_POPULATE: (
  | 'class'
  | 'subclass'
  | 'group'
  | 'subgroup'
  | 'headquarters'
  | 'masterAgent'
)[] = ['class', 'subclass', 'group', 'subgroup', 'headquarters', 'masterAgent'];

interface CreateClientData {
  headquarters_id?: string;
  master_agent_id?: string;
  class_id?: string;
  subclass_id?: string;
  group_id?: string;
  subgroup_id?: string;
  person_type: string;
  document_number: string;
  name: string;
  phone?: string;
  email?: string;
  bank_code?: string;
  agency?: string;
  account?: string;
  account_digit?: string;
  account_type?: 'CHECKING' | 'SAVINGS';
  front_document_url?: string;
  back_document_url?: string;
}

type UpdateClientData = Partial<CreateClientData & { is_active: boolean }>;

interface ResolvedClassification {
  clientClass?: ClientClass;
  subclass?: ClientSubclass;
  group?: ClientGroup;
  subgroup?: ClientSubgroup;
}

@Injectable()
export class ClientsService {
  private readonly logger: Logger = new Logger(ClientsService.name);

  public constructor(
    @InjectRepository(Client) private readonly repo: EntityRepository<Client>,
    @InjectRepository(ClientClass) private readonly classRepo: EntityRepository<ClientClass>,
    @InjectRepository(ClientSubclass)
    private readonly subclassRepo: EntityRepository<ClientSubclass>,
    @InjectRepository(ClientGroup) private readonly groupRepo: EntityRepository<ClientGroup>,
    @InjectRepository(ClientSubgroup)
    private readonly subgroupRepo: EntityRepository<ClientSubgroup>,
    private readonly em: EntityManager,
  ) {}

  public async findAll(): Promise<ClientResponse[]> {
    const clients = await this.repo.find({ isActive: true }, { populate: this.populations() });
    return toClientResponseList(clients);
  }

  /**
   * Empresas (PJ) ativas para o seletor "Empresa" do modal Nova proposta (P32).
   * Busca por nome ou CNPJ e devolve só o necessário, no máximo `COMPANY_SEARCH_MAX` itens.
   */
  public async searchCompanies(query = '', limit = COMPANY_SEARCH_MAX): Promise<CompanyOption[]> {
    const term = query.trim().slice(0, 100);
    const digits = term.replace(/\D/g, '');
    const where: FilterQuery<Client> = { personType: 'CORPORATE', isActive: true };
    if (term) {
      const byName = { name: { $ilike: `%${escapeLike(term)}%` } };
      where.$or =
        digits.length >= 2 ? [byName, { documentNumber: { $like: `%${digits}%` } }] : [byName];
    }

    const companies = await this.repo.find(where, {
      orderBy: { name: 'asc' },
      limit: Math.min(Math.max(1, Math.trunc(limit) || COMPANY_SEARCH_MAX), COMPANY_SEARCH_MAX),
      fields: ['id', 'name', 'documentNumber'],
    });
    return companies.map((c) => ({ id: c.id, name: c.name, documentNumber: c.documentNumber }));
  }

  public async findByDocument(documentNumber: string): Promise<ClientResponse | null> {
    if (documentNumber.replace(/\D/g, '').length >= FULL_DOCUMENT_LENGTH) {
      const client = await this.repo.findOne(
        { documentNumber, isActive: true },
        { populate: this.populations() },
      );
      await this.logRestConsultation(documentNumber, client ? 'GRANTED' : 'NOT_FOUND');
      return client ? toClientResponse(client) : null;
    }
    return null;
  }

  public async findOne(id: string): Promise<ClientResponse | null> {
    const client = await this.repo.findOne({ id }, { populate: this.populations() });
    return client ? toClientResponse(client) : null;
  }

  public async create(data: CreateClientData): Promise<ClientResponse> {
    const document = this.parseDocument(data.document_number);
    const personType = data.person_type as ClientPersonType;
    const classification = await this.resolveClassifications(data, personType);
    const code = await nextClientCode(this.em);

    const client = Client.create({
      code,
      personType,
      documentNumber: document,
      name: data.name.trim().replace(/\s+/g, ' '),
      class: classification.clientClass,
      subclass: classification.subclass,
      group: classification.group,
      subgroup: classification.subgroup,
      phone: data.phone?.replace(/\D/g, '') || undefined,
      email: data.email?.trim().toLowerCase() || undefined,
      bankCode: data.bank_code?.replace(/\D/g, '') || undefined,
      agency: data.agency?.replace(/\D/g, '') || undefined,
      account: data.account?.replace(/\D/g, '') || undefined,
      accountDigit: data.account_digit?.replace(/\D/g, '') || undefined,
      accountType: data.account_type,
      frontDocumentUrl: data.front_document_url,
      backDocumentUrl: data.back_document_url,
    });

    await this.attachRelations(client, data);

    await this.em.persist(client).flush();
    await this.repo.populate(client, this.populations());
    return toClientResponse(client);
  }

  public async update(id: string, data: UpdateClientData): Promise<ClientResponse | null> {
    const client = await this.repo.findOne({ id }, { populate: this.populations() });
    if (!client) return null;

    if (data.person_type !== undefined) {
      const personType = data.person_type as ClientPersonType;
      await this.assertAllowedPersonType(
        data.class_id ? await this.classRepo.findOne({ id: data.class_id }) : client.class,
        data.subclass_id
          ? await this.subclassRepo.findOne({ id: data.subclass_id })
          : client.subclass,
        personType,
      );
      client.personType = personType;
    }

    if (data.document_number !== undefined)
      client.documentNumber = this.parseDocument(data.document_number);
    if (data.name !== undefined) client.name = data.name.trim().replace(/\s+/g, ' ');
    if (data.phone !== undefined) client.phone = data.phone.replace(/\D/g, '') || undefined;
    if (data.email !== undefined) {
      client.email = data.email.trim().toLowerCase() || undefined;
    }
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

    const classification = await this.updateClassifications(data, client.personType);
    if (classification.clientClass !== undefined) client.class = classification.clientClass;
    if (classification.subclass !== undefined) client.subclass = classification.subclass;
    if (classification.group !== undefined) client.group = classification.group;
    if (classification.subgroup !== undefined) client.subgroup = classification.subgroup;

    await this.attachRelations(client, data);

    await this.em.persist(client).flush();
    return toClientResponse(client);
  }

  public async getClassifications(): Promise<ClientClassificationsResponse> {
    const [classes, groups] = await Promise.all([
      this.classRepo.find(
        { isActive: true },
        { populate: ['subclasses'], orderBy: { code: 'ASC' } },
      ),
      this.groupRepo.find(
        { isActive: true },
        { populate: ['subgroups'], orderBy: { code: 'ASC' } },
      ),
    ]);

    const classResponses: ClientClassResponse[] = classes
      .map((clientClass) => ({
        id: clientClass.id,
        code: clientClass.code,
        name: clientClass.name,
        allowedPersonTypes: [...clientClass.allowedPersonTypes],
        subclasses: clientClass.subclasses
          .getItems()
          .filter((subclass) => subclass.isActive)
          .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
          .map(
            (subclass): ClientSubclassResponse => ({
              id: subclass.id,
              code: subclass.code,
              name: subclass.name,
              allowedPersonTypes: [...subclass.allowedPersonTypes],
            }),
          ),
      }))
      .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));

    const groupResponses: ClientGroupResponse[] = groups.map((group) => ({
      id: group.id,
      code: group.code,
      name: group.name,
      subgroups: group.subgroups
        .getItems()
        .filter((subgroup) => subgroup.isActive)
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
        .map(
          (subgroup): ClientSubgroupResponse => ({
            id: subgroup.id,
            code: subgroup.code,
            name: subgroup.name,
          }),
        ),
    }));

    return { classes: classResponses, groups: groupResponses };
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
    const client = await this.repo.findOne({ id }, { populate: this.populations() });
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
      { populate: ['headquarters', 'masterAgent', 'class', 'subclass'] },
    );
    return toNetworkResponseList(
      clients.map((c) => ({
        client_id: c.id,
        client_name: c.name,
        client_code: c.code,
        document_number: c.documentNumber,
        class_name: c.class?.name ?? null,
        subclass_name: c.subclass?.name ?? null,
        headquarters_name: c.headquarters?.name ?? null,
        master_agent_name: c.masterAgent?.name ?? null,
      })),
    );
  }

  private populations(): (
    | 'class'
    | 'subclass'
    | 'group'
    | 'subgroup'
    | 'headquarters'
    | 'masterAgent'
  )[] {
    return CLIENT_POPULATE;
  }

  private async attachRelations(client: Client, data: Partial<CreateClientData>): Promise<void> {
    if (data.headquarters_id !== undefined) {
      if (data.headquarters_id) {
        const hq = await this.repo.findOne({ id: data.headquarters_id });
        if (!hq) {
          throw new BadRequestException(`Headquarters not found: ${data.headquarters_id}`);
        }
        client.headquarters = hq;
      } else {
        client.headquarters = undefined;
      }
    }

    if (data.master_agent_id !== undefined) {
      if (data.master_agent_id) {
        const agent = await this.repo.findOne({ id: data.master_agent_id });
        if (!agent) {
          throw new BadRequestException(`Master agent not found: ${data.master_agent_id}`);
        }
        client.masterAgent = agent;
      } else {
        client.masterAgent = undefined;
      }
    }
  }

  private async updateClassifications(
    data: UpdateClientData,
    personType: ClientPersonType,
  ): Promise<Partial<ResolvedClassification>> {
    const fieldsToResolve: (keyof CreateClientData)[] = [
      'class_id',
      'subclass_id',
      'group_id',
      'subgroup_id',
    ];
    const changed = fieldsToResolve.filter((field) => data[field] !== undefined) as (
      | 'class_id'
      | 'subclass_id'
      | 'group_id'
      | 'subgroup_id'
    )[];

    if (changed.length === 0) return {};

    const resolution = await this.resolveClassifications(
      {
        class_id: data.class_id,
        subclass_id: data.subclass_id,
        group_id: data.group_id,
        subgroup_id: data.subgroup_id,
      } as CreateClientData,
      personType,
    );

    return resolution;
  }

  /**
   * Resolve e valida a classificação informada:
   *  - classe/subclasse e grupo/subgrupo precisam existir e estar ativos;
   *  - subclasse deve pertencer à classe informada;
   *  - subtipo deve pertencer ao grupo informado;
   *  - o person_type do cliente deve ser permitido pela classe/subclasse.
   */
  private async resolveClassifications(
    data: CreateClientData,
    personType: ClientPersonType,
  ): Promise<ResolvedClassification> {
    const resolved: ResolvedClassification = {};

    if (data.class_id) {
      const clientClass = await this.classRepo.findOne({ id: data.class_id, isActive: true });
      if (!clientClass) {
        throw new BadRequestException(`Client class not found: ${data.class_id}`);
      }
      resolved.clientClass = clientClass;
      if (!clientClass.allows(personType)) {
        throw new BadRequestException(
          `person_type ${personType} is not allowed for client class ${clientClass.code}`,
        );
      }
    }

    if (data.subclass_id) {
      const subclass = await this.subclassRepo.findOne({ id: data.subclass_id, isActive: true });
      if (!subclass) {
        throw new BadRequestException(`Client subclass not found: ${data.subclass_id}`);
      }
      if (resolved.clientClass && subclass.class.id !== resolved.clientClass.id) {
        throw new BadRequestException('subclass does not belong to the informed class');
      }
      if (!subclass.allows(personType)) {
        throw new BadRequestException(
          `person_type ${personType} is not allowed for client subclass ${subclass.code}`,
        );
      }
      resolved.subclass = subclass;
    }

    if (data.group_id) {
      const group = await this.groupRepo.findOne({ id: data.group_id, isActive: true });
      if (!group) {
        throw new BadRequestException(`Client group not found: ${data.group_id}`);
      }
      resolved.group = group;
    }

    if (data.subgroup_id) {
      const subgroup = await this.subgroupRepo.findOne({ id: data.subgroup_id, isActive: true });
      if (!subgroup) {
        throw new BadRequestException(`Client subgroup not found: ${data.subgroup_id}`);
      }
      if (resolved.group && subgroup.group.id !== resolved.group.id) {
        throw new BadRequestException('subgroup does not belong to the informed group');
      }
      resolved.subgroup = subgroup;
    }

    return resolved;
  }

  private async assertAllowedPersonType(
    clientClass: ClientClass | null | undefined,
    subclass: ClientSubclass | null | undefined,
    personType: ClientPersonType,
  ): Promise<void> {
    if (clientClass && !clientClass.allows(personType)) {
      throw new BadRequestException(
        `person_type ${personType} is not allowed for client class ${clientClass.code}`,
      );
    }
    if (subclass && !subclass.allows(personType)) {
      throw new BadRequestException(
        `person_type ${personType} is not allowed for client subclass ${subclass.code}`,
      );
    }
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
