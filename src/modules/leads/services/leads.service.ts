import type { EntityRepository } from '@mikro-orm/core';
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
import { InvitesService, type LeadDuplicate } from '../../invites/services/invites.service';
import { StorageService, type UploadedKycFile } from '../../storage/storage.service';
import type { CompleteRegistrationDto } from '../dto/complete-registration.dto';
import type { CreateLeadDto } from '../dto/create-lead.dto';
import { type LeadClientRef, type LeadResponse, toLeadResponse } from '../dto/lead-response.dto';
import type { UpdateLeadDto } from '../dto/update-lead.dto';
import {
  LEAD_KINDS,
  LEAD_STATUSES,
  Lead,
  type LeadDocument,
  type LeadField,
  type LeadKind,
  type LeadStatus,
} from '../lead.entity';

export const LEAD_MAX_FILES = 12;
/** Campo do aceite da política de privacidade no formulário do convite. */
export const PRIVACY_FIELD = 'aceite_privacidade';
const MAX_FIELDS = 40;

/** F60: o que a página do Link 2 mostra. */
export interface PublicRegistration {
  status: 'PENDING' | 'DONE';
  /** Primeiro nome, para o cumprimento. */
  firstName: string;
  personType: 'INDIVIDUAL' | 'CORPORATE' | null;
}

export interface LeadFilters {
  kind?: string;
  status?: string;
  /** Id do parceiro que convidou, `creditamos` (convite da Creditamos) ou `any` (qualquer convite). */
  inviter?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Contato com os avisos de duplicado (CPF/CNPJ ou telefone já cadastrados). */
export interface LeadDetailResponse extends LeadResponse {
  duplicates: LeadDuplicate[];
}

@Injectable()
export class LeadsService {
  private readonly logger = new Logger(LeadsService.name);

  public constructor(
    @InjectRepository(Lead) private readonly repo: EntityRepository<Lead>,
    private readonly storage: StorageService,
    private readonly em: EntityManager,
    private readonly invites: InvitesService,
  ) {}

  /**
   * Registra um formulário da landing. Valida todos os arquivos antes de gravar
   * qualquer coisa, para um anexo inválido não deixar um contato pela metade.
   */
  public async create(dto: CreateLeadDto, files: UploadedKycFile[] = []): Promise<Lead> {
    if (files.length > LEAD_MAX_FILES) {
      throw new BadRequestException(`Envie no máximo ${LEAD_MAX_FILES} arquivos`);
    }
    for (const file of files) this.storage.validateDocument(file);

    const invite = dto.invite ? await this.invites.resolveForSignup(dto.invite) : null;
    const fields: LeadField[] = parseFields(dto.fields);
    // D16: o cadastro pelo convite exige o aceite da política de privacidade.
    if (invite && !fields.some((field) => field.name === PRIVACY_FIELD && field.value === 'Sim')) {
      throw new BadRequestException('privacy consent required');
    }
    const labels: Record<string, string> = parseLabels(dto.file_labels);

    const lead: Lead = Lead.create({
      kind: dto.kind,
      personType: dto.person_type,
      name: dto.name,
      email: dto.email?.toLowerCase(),
      phone: dto.phone,
      documentNumber: dto.document,
      message: dto.message,
      fields,
      sourcePage: dto.source,
      inviteLinkId: invite?.linkId,
      inviterId: invite?.inviterId ?? undefined,
    });

    const documents: LeadDocument[] = [];
    for (const file of files) {
      const field: string = file.fieldname ?? 'arquivo';
      const stored = await this.storage.saveLeadDocument(file, lead.id, field);
      documents.push({
        field,
        label: labels[field] ?? field,
        fileName: file.originalname.slice(0, 200),
        url: stored.url,
        mimeType: stored.mimeType,
        size: stored.size,
      });
    }
    lead.documents = documents;

    await this.em.persist(lead).flush();
    if (invite) await this.invites.recordSignup(invite.linkId);
    this.logger.log(`Lead ${lead.kind} recebido (${lead.id}) com ${documents.length} arquivo(s)`);
    return lead;
  }

  /** F60: página do Link 2. Mostra só o primeiro nome e o tipo de cadastro. */
  public async openRegistration(token: string): Promise<PublicRegistration> {
    const lead: Lead = await this.leadByRegistration(token);
    return {
      status: lead.registrationCompletedAt || lead.clientId ? 'DONE' : 'PENDING',
      firstName: (lead.registrationApproval?.name ?? lead.name).trim().split(/\s+/)[0] ?? '',
      personType: lead.personType ?? null,
    };
  }

  /**
   * F60: Link 2 preenchido. Confere o CPF/CNPJ (válido, do tipo escolhido no
   * Link 1 e sem outro cadastro), guarda dados e documentos no mesmo contato e
   * cria o parceiro com o que a equipe escolheu na aprovação.
   */
  public async completeRegistration(
    token: string,
    dto: CompleteRegistrationDto,
    files: UploadedKycFile[] = [],
  ): Promise<void> {
    const lead: Lead = await this.leadByRegistration(token);
    if (lead.registrationCompletedAt || lead.clientId) {
      throw new ConflictException('registration already completed');
    }
    if (files.length > LEAD_MAX_FILES) {
      throw new BadRequestException(`Envie no máximo ${LEAD_MAX_FILES} arquivos`);
    }
    for (const file of files) this.storage.validateDocument(file);

    const document: Document = Document.create(dto.document);
    if (lead.personType && (lead.personType === 'INDIVIDUAL') !== document.isCpf()) {
      throw new BadRequestException(
        lead.personType === 'INDIVIDUAL' ? 'document must be a CPF' : 'document must be a CNPJ',
      );
    }
    const duplicates: LeadDuplicate[] = await this.invites.duplicatesOf({
      documentNumber: document.value,
      phone: lead.phone,
    });
    if (duplicates.some((duplicate) => duplicate.match === 'document')) {
      throw new ConflictException('document already registered');
    }

    const labels: Record<string, string> = parseLabels(dto.file_labels);
    const documents: LeadDocument[] = [...(lead.documents ?? [])];
    for (const file of files) {
      const field: string = file.fieldname ?? 'arquivo';
      const stored = await this.storage.saveLeadDocument(file, lead.id, field);
      documents.push({
        field,
        label: labels[field] ?? field,
        fileName: file.originalname.slice(0, 200),
        url: stored.url,
        mimeType: stored.mimeType,
        size: stored.size,
      });
    }
    lead.documents = documents;
    lead.fields = [...(lead.fields ?? []), ...parseFields(dto.fields)].slice(0, MAX_FIELDS * 2);
    lead.documentNumber = document.value;
    lead.personType ??= document.isCpf() ? 'INDIVIDUAL' : 'CORPORATE';
    await this.em.flush();

    try {
      const client = await this.invites.finishRegistration(lead);
      this.logger.log(`Link 2 do contato ${lead.id} concluído: parceiro ${client.code}`);
    } catch (error: unknown) {
      // Os dados e documentos já estão no contato: a equipe aprova pelo painel.
      lead.status = 'NEW';
      await this.em.flush();
      this.logger.error(
        `Link 2 do contato ${lead.id} gravado, mas o parceiro não foi criado: ${(error as Error).message}`,
      );
    }
  }

  private async leadByRegistration(token: string): Promise<Lead> {
    const lead: Lead | null = token
      ? await this.repo.findOne({ registrationToken: token.slice(0, 64) })
      : null;
    if (!lead) throw new NotFoundException('registration not found');
    return lead;
  }

  public async findAll(filters: LeadFilters = {}): Promise<LeadResponse[]> {
    const where: Record<string, unknown> = {};
    if (filters.kind && (LEAD_KINDS as readonly string[]).includes(filters.kind)) {
      where.kind = filters.kind as LeadKind;
    }
    if (filters.status && (LEAD_STATUSES as readonly string[]).includes(filters.status)) {
      where.status = filters.status as LeadStatus;
    }
    if (filters.inviter === 'creditamos') {
      where.inviteLinkId = { $ne: null };
      where.inviterId = null;
    } else if (filters.inviter === 'any') {
      where.inviteLinkId = { $ne: null };
    } else if (filters.inviter && UUID.test(filters.inviter)) {
      where.inviterId = filters.inviter;
    }
    const leads = await this.repo.find(where, { orderBy: { createdAt: 'DESC' }, limit: 1000 });
    const names = await this.clientNames(leads);
    return leads.map((lead) => toLeadResponse(lead, names));
  }

  public async findOne(id: string): Promise<LeadDetailResponse> {
    const lead = await this.repo.findOne({ id });
    if (!lead) throw new NotFoundException('Contato não encontrado');
    const duplicates: LeadDuplicate[] = lead.clientId
      ? []
      : await this.invites.duplicatesOf({ documentNumber: lead.documentNumber, phone: lead.phone });
    return { ...toLeadResponse(lead, await this.clientNames([lead])), duplicates };
  }

  /** Código e nome de quem convidou e do parceiro criado, numa consulta só. */
  private async clientNames(leads: Lead[]): Promise<Map<string, LeadClientRef>> {
    const ids: string[] = [
      ...new Set(
        leads.flatMap((lead) => [lead.inviterId, lead.clientId]).filter((id): id is string => !!id),
      ),
    ];
    if (!ids.length) return new Map();
    const rows: LeadClientRef[] = await this.em
      .getConnection()
      .execute(
        `select id, code, name from clients where id in (${ids.map(() => '?').join(', ')})`,
        ids,
      );
    return new Map(rows.map((row) => [row.id, { id: row.id, code: row.code, name: row.name }]));
  }

  public async update(id: string, dto: UpdateLeadDto): Promise<LeadResponse> {
    const lead = await this.repo.findOne({ id });
    if (!lead) throw new NotFoundException('Contato não encontrado');
    if (dto.status) lead.status = dto.status;
    if (dto.notes !== undefined) lead.notes = dto.notes.trim() || undefined;
    await this.em.flush();
    return toLeadResponse(lead, await this.clientNames([lead]));
  }

  /**
   * Arquivo de um documento do contato, para o painel abrir com login.
   * `index` é a posição do documento na lista do contato.
   */
  public async getDocument(
    id: string,
    index: number,
  ): Promise<{ data: Uint8Array; mimeType: string; fileName: string }> {
    const lead = await this.repo.findOne({ id });
    const doc: LeadDocument | undefined = lead?.documents?.[index];
    if (!lead || !doc) throw new NotFoundException('Documento não encontrado');
    const data: Uint8Array = await this.storage.readLeadDocument(doc.url, lead.id);
    return { data, mimeType: doc.mimeType, fileName: doc.fileName };
  }

  /** Quantos contatos ainda não foram atendidos (aviso no menu do painel). */
  public async countNew(): Promise<{ count: number }> {
    return { count: await this.repo.count({ status: 'NEW' }) };
  }
}

/** `[{ name, label, value }]` vindo do formulário; ignora entradas malformadas. */
export function parseFields(raw?: string): LeadField[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new BadRequestException('fields must be valid JSON');
  }
  if (!Array.isArray(parsed)) throw new BadRequestException('fields must be an array');
  if (parsed.length > MAX_FIELDS) {
    throw new BadRequestException(`fields must have at most ${MAX_FIELDS} items`);
  }
  return parsed.flatMap((item): LeadField[] => {
    if (!item || typeof item !== 'object') return [];
    const { name, label, value } = item as Record<string, unknown>;
    if (typeof name !== 'string' || typeof value !== 'string') return [];
    const text = value.trim();
    if (!text) return [];
    return [
      {
        name: name.slice(0, 60),
        label: (typeof label === 'string' && label.trim() ? label : name).trim().slice(0, 120),
        value: text.slice(0, 2000),
      },
    ];
  });
}

export function parseLabels(raw?: string): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>)
        .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
        .map(([key, value]) => [key, value.trim().slice(0, 120)]),
    );
  } catch {
    return {};
  }
}
