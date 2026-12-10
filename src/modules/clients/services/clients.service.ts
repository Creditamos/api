import type { EntityRepository, FilterQuery } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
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
const CLIENT_SEARCH_MAX = 20;
/** Representantes/parceiros: classe 2 ou subclasses 1.10 e 1.11 (mesma regra do painel). */
const PARTNER_FILTER: FilterQuery<Client> = {
  $or: [{ class: { code: '2' } }, { subclass: { code: { $in: ['1.10', '1.11'] } } }],
};

/** Opção dos seletores de cliente (Empresa, Matriz, Representante). */
export interface ClientOption {
  id: string;
  code: string;
  name: string;
  personType: string;
  /** CNPJ (só dígitos) para empresas; `null` para PF, para não expor o CPF na busca. */
  documentNumber: string | null;
  subclassName: string | null;
}

export interface ClientSearchOptions {
  query?: string;
  personType?: ClientPersonType;
  /** Só representantes/parceiros; se não houver nenhum cadastrado, busca entre todos. */
  partnersOnly?: boolean;
  excludeId?: string;
  limit?: number;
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

interface CurrentClassification {
  classId?: string;
  subclassId?: string;
  groupId?: string;
  subgroupId?: string;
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

  public async findAll(active: boolean | null = true): Promise<ClientResponse[]> {
    const clients = await this.repo.find(active === null ? {} : { isActive: active }, {
      populate: this.populations(),
    });
    return toClientResponseList(clients);
  }

  /**
   * Busca para os seletores de cliente (P32, P38): só clientes ativos, por nome, código ou
   * documento, no máximo `CLIENT_SEARCH_MAX` itens. Substitui baixar a lista inteira no painel.
   */
  public async searchClients(options: ClientSearchOptions = {}): Promise<ClientOption[]> {
    const term = (options.query ?? '').trim().slice(0, 100);
    const digits = term.replace(/\D/g, '');
    const filters: FilterQuery<Client>[] = [{ isActive: true }];
    if (options.personType) filters.push({ personType: options.personType });
    if (options.excludeId) filters.push({ id: { $ne: options.excludeId } });
    if (term) {
      const text: FilterQuery<Client>[] = [
        { name: { $ilike: `%${escapeLike(term)}%` } },
        { code: { $ilike: `${escapeLike(term)}%` } },
      ];
      if (digits.length >= 2) text.push({ documentNumber: { $like: `%${digits}%` } });
      filters.push({ $or: text });
    }

    const limit = Math.min(
      Math.max(1, Math.trunc(options.limit ?? 0) || CLIENT_SEARCH_MAX),
      CLIENT_SEARCH_MAX,
    );
    const run = (where: FilterQuery<Client>[]) =>
      this.repo.find(where.length === 1 ? where[0] : { $and: where }, {
        orderBy: { name: 'asc' },
        limit,
        populate: ['subclass'],
      });

    let clients = await run(options.partnersOnly ? [...filters, PARTNER_FILTER] : filters);
    if (options.partnersOnly && clients.length === 0) {
      const partners = await this.repo.count({ $and: [{ isActive: true }, PARTNER_FILTER] });
      if (partners === 0) clients = await run(filters);
    }

    return clients.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      personType: c.personType,
      documentNumber: c.personType === 'CORPORATE' ? c.documentNumber : null,
      subclassName: c.subclass?.name ?? null,
    }));
  }

  /** Clientes ativos ligados a este (matriz ou representante): aba "Rede" do detalhe (P38). */
  public async findDependents(id: string): Promise<ClientResponse[]> {
    const clients = await this.repo.find(
      { isActive: true, $or: [{ headquarters: id }, { masterAgent: id }] },
      { populate: this.populations(), orderBy: { name: 'asc' } },
    );
    return toClientResponseList(clients);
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
    if (!client) return null;
    const dependents = await this.repo.count({
      isActive: true,
      $or: [{ headquarters: id }, { masterAgent: id }],
    });
    return { ...toClientResponse(client), hasDependents: dependents > 0 };
  }

  public async create(data: CreateClientData): Promise<ClientResponse> {
    const document = this.parseDocument(data.document_number);
    const personType = data.person_type as ClientPersonType;
    this.assertDocumentMatchesPersonType(document, personType);
    await this.assertDocumentAvailable(document);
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

    if (data.document_number !== undefined) {
      const document = this.parseDocument(data.document_number);
      if (document !== client.documentNumber)
        await this.assertDocumentAvailable(document, client.id);
      client.documentNumber = document;
    }
    this.assertDocumentMatchesPersonType(client.documentNumber, client.personType);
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

    const classification = await this.updateClassifications(data, client.personType, client);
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
  /** P45: CPF (11 dígitos) só em pessoa física; CNPJ (14) só em pessoa jurídica. */
  private assertDocumentMatchesPersonType(document: string, personType: ClientPersonType): void {
    const expected: number = personType === 'CORPORATE' ? 14 : 11;
    if (document.length !== expected) {
      throw new BadRequestException(
        personType === 'CORPORATE'
          ? 'Pessoa jurídica precisa de um CNPJ.'
          : 'Pessoa física precisa de um CPF.',
      );
    }
  }

  /** P45: documento repetido vira 409 com mensagem clara, inclusive de cliente inativo. */
  private async assertDocumentAvailable(document: string, exceptId?: string): Promise<void> {
    const existing = await this.repo.findOne(
      { documentNumber: document, ...(exceptId ? { id: { $ne: exceptId } } : {}) },
      { filters: false },
    );
    if (!existing) return;
    throw new ConflictException(
      existing.isActive
        ? `CPF/CNPJ já cadastrado para o cliente ${existing.name}.`
        : `CPF/CNPJ já cadastrado para o cliente ${existing.name}, que está inativo. Reative o cadastro em vez de criar outro.`,
    );
  }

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
    current: Client,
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
      {
        classId: current.class?.id,
        subclassId: current.subclass?.id,
        groupId: current.group?.id,
        subgroupId: current.subgroup?.id,
      },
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
    /** P50: a classificação que o cliente já tem continua válida mesmo inativa. */
    current: CurrentClassification = {},
  ): Promise<ResolvedClassification> {
    const resolved: ResolvedClassification = {};

    if (data.class_id) {
      const clientClass = await this.classRepo.findOne({ id: data.class_id });
      if (!clientClass || (!clientClass.isActive && clientClass.id !== current.classId)) {
        throw new BadRequestException('Classe não encontrada ou inativa.');
      }
      resolved.clientClass = clientClass;
      if (!clientClass.allows(personType)) {
        throw new BadRequestException(
          `person_type ${personType} is not allowed for client class ${clientClass.code}`,
        );
      }
    }

    if (data.subclass_id) {
      const subclass = await this.subclassRepo.findOne({ id: data.subclass_id });
      if (!subclass || (!subclass.isActive && subclass.id !== current.subclassId)) {
        throw new BadRequestException('Subclasse não encontrada ou inativa.');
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
      const group = await this.groupRepo.findOne({ id: data.group_id });
      if (!group || (!group.isActive && group.id !== current.groupId)) {
        throw new BadRequestException('Grupo não encontrado ou inativo.');
      }
      resolved.group = group;
    }

    if (data.subgroup_id) {
      const subgroup = await this.subgroupRepo.findOne({ id: data.subgroup_id });
      if (!subgroup || (!subgroup.isActive && subgroup.id !== current.subgroupId)) {
        throw new BadRequestException('Subgrupo não encontrado ou inativo.');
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
