import { registrationUrl } from '../../../common/config/acceptance.config';
import type { Lead, LeadDocument, LeadField } from '../lead.entity';

/**
 * Documento como o painel vê: `url` é a rota da API que entrega o arquivo com
 * login, nunca o caminho no storage (os arquivos não ficam públicos).
 */
export type LeadDocumentResponse = LeadDocument;

/** Rota do painel (`/api/*` repassa para a API) que entrega o documento. */
export function leadDocumentPath(leadId: string, index: number): string {
  return `/api/leads/${leadId}/documents/${index}`;
}

export interface LeadClientRef {
  id: string;
  code: string;
  name: string;
}

/** Nomes de clientes ligados ao contato (quem convidou e o parceiro criado). */
export type LeadClientNames = ReadonlyMap<string, LeadClientRef>;

/** F60: Link 2 do contato aprovado sem CPF/CNPJ. */
export interface LeadRegistrationResponse {
  url: string | null;
  sentAt: Date | null;
  completedAt: Date | null;
  approvedBy: string | null;
  approvedAt: string;
}

export interface LeadResponse {
  id: string;
  kind: string;
  status: string;
  personType: string | null;
  name: string;
  email: string | null;
  phone: string;
  documentNumber: string | null;
  message: string | null;
  fields: LeadField[];
  documents: LeadDocumentResponse[];
  sourcePage: string | null;
  notes: string | null;
  /** F30/F31: veio por um link de convite (do parceiro ou da Creditamos). */
  invited: boolean;
  /** Parceiro que convidou; `null` no convite da Creditamos e no site. */
  inviter: LeadClientRef | null;
  /** Cliente criado na aprovação como parceiro. */
  client: LeadClientRef | null;
  /** F60: aprovado pelo Link 1, aguardando ou com o Link 2 completo. */
  registration: LeadRegistrationResponse | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toLeadResponse(lead: Lead, names: LeadClientNames = new Map()): LeadResponse {
  return {
    id: lead.id,
    kind: lead.kind,
    status: lead.status,
    personType: lead.personType ?? null,
    name: lead.name,
    email: lead.email ?? null,
    phone: lead.phone,
    documentNumber: lead.documentNumber ?? null,
    message: lead.message ?? null,
    fields: lead.fields ?? [],
    documents: (lead.documents ?? []).map((doc, index) => ({
      field: doc.field,
      label: doc.label,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      size: doc.size,
      url: leadDocumentPath(lead.id, index),
    })),
    sourcePage: lead.sourcePage ?? null,
    notes: lead.notes ?? null,
    invited: !!lead.inviteLinkId,
    inviter: lead.inviterId ? (names.get(lead.inviterId) ?? null) : null,
    client: lead.clientId ? (names.get(lead.clientId) ?? null) : null,
    registration: lead.registrationApproval
      ? {
          url:
            lead.registrationToken && !lead.registrationCompletedAt
              ? registrationUrl(lead.registrationToken)
              : null,
          sentAt: lead.registrationSentAt ?? null,
          completedAt: lead.registrationCompletedAt ?? null,
          approvedBy: lead.registrationApproval.approvedBy ?? null,
          approvedAt: lead.registrationApproval.approvedAt,
        }
      : null,
    createdAt: lead.createdAt,
    updatedAt: lead.updatedAt,
  };
}
