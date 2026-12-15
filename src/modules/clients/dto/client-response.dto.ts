import type { Client } from '../entities/client.entity';

export interface ClientClassificationRef {
  id: string;
  code: string;
  name: string;
}

/**
 * P22: campos do cadastro que ainda faltam. Qualquer pendência deixa o cadastro incompleto.
 * Documento, nome e tipo de pessoa já são obrigatórios na criação, por isso não aparecem aqui.
 */
export const CLIENT_PENDING_ITEMS = [
  'phone',
  'email',
  'class',
  'bank_code',
  'agency',
  'account',
  'account_digit',
  'account_type',
  'front_document',
  'back_document',
] as const;
export type ClientPendingItem = (typeof CLIENT_PENDING_ITEMS)[number];

function blank(value: string | null | undefined): boolean {
  return value == null || value.trim() === '';
}

export function clientPendingItems(client: Client): ClientPendingItem[] {
  const missing: Record<ClientPendingItem, boolean> = {
    phone: blank(client.phone),
    email: blank(client.email),
    class: !client.class,
    bank_code: blank(client.bankCode),
    agency: blank(client.agency),
    account: blank(client.account),
    account_digit: blank(client.accountDigit),
    account_type: blank(client.accountType),
    front_document: blank(client.frontDocumentUrl),
    back_document: blank(client.backDocumentUrl),
  };
  return CLIENT_PENDING_ITEMS.filter((item) => missing[item]);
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
  /** F12: data de nascimento (AAAA-MM-DD), quando o bot pediu. */
  birthDate: string | null;
  bankCode: string | null;
  agency: string | null;
  account: string | null;
  accountDigit: string | null;
  accountType: string | null;
  frontDocumentUrl: string | null;
  backDocumentUrl: string | null;
  isActive: boolean;
  createdAt: Date;
  /** P22: o que falta no cadastro, na ordem do formulário. Vazio = cadastro completo. */
  pendingItems: ClientPendingItem[];
  isComplete: boolean;
}

/*
 * P39: documento e telefone saem completos. Todas as rotas de clientes exigem sessão de
 * administrador (`@AdminAuth`), o painel precisa dos valores para editar, buscar e abrir
 * propostas, e a máscara de exibição fica no painel (`web/src/lib/format.ts`). As antigas
 * `maskDocument`/`maskPhone` daqui apagavam os dígitos (`/\d/g` no lugar de `/\D/g`) e
 * devolviam texto vazio; foram removidas.
 */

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
    documentNumber: client.documentNumber,
    name: client.name,
    phone: client.phone ?? null,
    email: client.email ?? null,
    birthDate: client.birthDate ?? null,
    bankCode: client.bankCode ?? null,
    agency: client.agency ?? null,
    account: client.account ?? null,
    accountDigit: client.accountDigit ?? null,
    accountType: client.accountType ?? null,
    frontDocumentUrl: client.frontDocumentUrl ?? null,
    backDocumentUrl: client.backDocumentUrl ?? null,
    isActive: client.isActive,
    createdAt: client.createdAt,
    ...(() => {
      const pendingItems = clientPendingItems(client);
      return { pendingItems, isComplete: pendingItems.length === 0 };
    })(),
  };
}

export function toClientResponseList(clients: Client[]): ClientResponse[] {
  return clients.map(toClientResponse);
}
