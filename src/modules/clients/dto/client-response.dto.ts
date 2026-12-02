import type { Client } from '../entities/client.entity';

export interface ClientClassificationRef {
  id: string;
  code: string;
  name: string;
}

export interface ClientResponse {
  id: string;
  code: string;
  headquarters: string | null;
  masterAgent: string | null;
  /** Código e nome da matriz/empresa, para exibir sem buscar a lista de clientes (P38). */
  headquartersRef: ClientClassificationRef | null;
  /** Código e nome do representante/parceiro master (P38). */
  masterAgentRef: ClientClassificationRef | null;
  /** Só em GET /clients/:id: há clientes ativos ligados a este (matriz ou representante). */
  hasDependents?: boolean;
  class: ClientClassificationRef | null;
  subclass: ClientClassificationRef | null;
  group: ClientClassificationRef | null;
  subgroup: ClientClassificationRef | null;
  personType: string;
  documentNumber: string;
  name: string;
  phone: string | null;
  email: string | null;
  bankCode: string | null;
  agency: string | null;
  account: string | null;
  accountDigit: string | null;
  accountType: string | null;
  frontDocumentUrl: string | null;
  backDocumentUrl: string | null;
  isActive: boolean;
  createdAt: Date;
}

function replaceDigits(original: string, masked: string): string {
  let di = 0;
  return original.replace(/\d/g, () => masked[di++] ?? '');
}

export function maskDocument(value: string): string {
  const digits = value.replace(/\d/g, '');
  if (digits.length <= 4) return '*'.repeat(digits.length);
  const masked = digits.slice(0, -4).replace(/\d/g, '*') + digits.slice(-4);
  return replaceDigits(value, masked);
}

export function maskPhone(value: string | null): string | null {
  if (!value) return null;
  const digits = value.replace(/\d/g, '');
  if (digits.length <= 6) return '*'.repeat(digits.length);
  const keepStart = 2;
  const keepEnd = 4;
  const masked =
    digits.slice(0, keepStart) +
    '*'.repeat(digits.length - keepStart - keepEnd) +
    digits.slice(-keepEnd);
  return replaceDigits(value, masked);
}

export function toClientResponse(client: Client): ClientResponse {
  return {
    id: client.id,
    code: client.code,
    headquarters: client.headquarters?.id ?? null,
    masterAgent: client.masterAgent?.id ?? null,
    headquartersRef: client.headquarters
      ? {
          id: client.headquarters.id,
          code: client.headquarters.code,
          name: client.headquarters.name,
        }
      : null,
    masterAgentRef: client.masterAgent
      ? { id: client.masterAgent.id, code: client.masterAgent.code, name: client.masterAgent.name }
      : null,
    class: client.class
      ? { id: client.class.id, code: client.class.code, name: client.class.name }
      : null,
    subclass: client.subclass
      ? { id: client.subclass.id, code: client.subclass.code, name: client.subclass.name }
      : null,
    group: client.group
      ? { id: client.group.id, code: client.group.code, name: client.group.name }
      : null,
    subgroup: client.subgroup
      ? { id: client.subgroup.id, code: client.subgroup.code, name: client.subgroup.name }
      : null,
    personType: client.personType,
    documentNumber: maskDocument(client.documentNumber),
    name: client.name,
    phone: maskPhone(client.phone ?? null),
    email: client.email ?? null,
    bankCode: client.bankCode ?? null,
    agency: client.agency ?? null,
    account: client.account ?? null,
    accountDigit: client.accountDigit ?? null,
    accountType: client.accountType ?? null,
    frontDocumentUrl: client.frontDocumentUrl ?? null,
    backDocumentUrl: client.backDocumentUrl ?? null,
    isActive: client.isActive,
    createdAt: client.createdAt,
  };
}

export function toClientResponseList(clients: Client[]): ClientResponse[] {
  return clients.map(toClientResponse);
}
