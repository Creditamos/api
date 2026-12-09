import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { StorageService, type UploadedKycFile } from '../../storage/storage.service';
import type { CreateLeadDto } from '../dto/create-lead.dto';
import { type LeadResponse, toLeadResponse } from '../dto/lead-response.dto';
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
const MAX_FIELDS = 40;

export interface LeadFilters {
  kind?: string;
  status?: string;
}

@Injectable()
export class LeadsService {
  private readonly logger = new Logger(LeadsService.name);

  public constructor(
    @InjectRepository(Lead) private readonly repo: EntityRepository<Lead>,
    private readonly storage: StorageService,
    private readonly em: EntityManager,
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

    const fields: LeadField[] = parseFields(dto.fields);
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
    this.logger.log(`Lead ${lead.kind} recebido (${lead.id}) com ${documents.length} arquivo(s)`);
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
    const leads = await this.repo.find(where, { orderBy: { createdAt: 'DESC' }, limit: 1000 });
    return leads.map(toLeadResponse);
  }

  public async findOne(id: string): Promise<LeadResponse> {
    const lead = await this.repo.findOne({ id });
    if (!lead) throw new NotFoundException('Contato não encontrado');
    return toLeadResponse(lead);
  }

  public async update(id: string, dto: UpdateLeadDto): Promise<LeadResponse> {
    const lead = await this.repo.findOne({ id });
    if (!lead) throw new NotFoundException('Contato não encontrado');
    if (dto.status) lead.status = dto.status;
    if (dto.notes !== undefined) lead.notes = dto.notes.trim() || undefined;
    await this.em.flush();
    return toLeadResponse(lead);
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
