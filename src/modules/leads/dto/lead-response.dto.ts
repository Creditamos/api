import type { Lead, LeadDocument, LeadField } from '../lead.entity';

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
  documents: LeadDocument[];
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
    documents: lead.documents ?? [],
    sourcePage: lead.sourcePage ?? null,
    notes: lead.notes ?? null,
    createdAt: lead.createdAt,
    updatedAt: lead.updatedAt,
  };
}
