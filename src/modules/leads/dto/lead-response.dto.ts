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
  createdAt: Date;
  updatedAt: Date;
}

export function toLeadResponse(lead: Lead): LeadResponse {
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
    createdAt: lead.createdAt,
    updatedAt: lead.updatedAt,
  };
}
