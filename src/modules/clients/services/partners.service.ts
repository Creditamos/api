import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Phone } from '../../../value-objects/phone.vo';

/** F29: todos os tipos de parceiro são a classe "2" de clientes. */
export const PARTNER_CLASS_CODE = '2';

export interface PartnerSummary {
  id: string;
  code: string;
  name: string;
  personType: string;
  documentNumber: string;
  /** WhatsApp do cadastro: o bot reconhece o parceiro por ele (F11). */
  phone: string | null;
  email: string | null;
  isActive: boolean;
  createdAt: string;
  /** Tipo de parceiro (subclasse), ex.: "1.10 Parceiro Representante". */
  type: { code: string; name: string } | null;
  /** `isPartner` falso: o representante é um cliente de outra classe (abre em Clientes). */
  representative: { id: string; name: string; isPartner: boolean } | null;
  /** F23: linhas de produto que ele pode indicar. */
  productLines: { code: string; name: string }[];
  /**
   * Parceiros ativos que têm este como representante. Os clientes indicados
   * também apontam para o parceiro (bot), mas não entram na rede.
   */
  networkCount: number;
  indicationsTotal: number;
  /** Indicações do mês corrente (horário de Brasília). */
  indicationsMonth: number;
  lastIndicationAt: string | null;
  /** F30: cadastros recebidos pelo link de convite do parceiro. */
  inviteSignups: number;
  /** F30: desses cadastros, quantos a equipe aprovou como parceiros. */
  inviteApproved: number;
}

export interface PartnerIndication {
  id: string;
  code: number | null;
  clientName: string;
  lineName: string | null;
  status: string;
  requestedAmount: string;
  health: boolean;
  createdAt: string;
}

/** F54: conversa do bot com o parceiro e o que merece atenção do gestor. */
export interface PartnerBotActivity {
  /** As últimas mensagens, da mais antiga para a mais nova. */
  messages: { id: string; at: string; direction: 'IN' | 'OUT'; text: string }[];
  /** CPF ou CNPJ já cadastrado que ele tentou indicar (guardado por 90 dias). */
  blocked: {
    document: string;
    attempts: number;
    lastAt: string;
    /** F55: cadastro ativo com este CPF ou CNPJ, e de quem ele é hoje. */
    client: { id: string; name: string; isPartner: boolean; agentName: string | null } | null;
    /** F55: a última liberação deste cliente para o parceiro. */
    release: {
      id: string;
      at: string;
      by: string | null;
      transferred: boolean;
      usedAt: string | null;
      proposalId: string | null;
    } | null;
  }[];
  /** Telefone de cliente repetido em clientes diferentes, ou igual ao do parceiro. */
  phones: { phone: string; clients: string[]; ownPhone: boolean }[];
}

const BOT_MESSAGES_LIMIT = 300;

interface PartnerRow {
  id: string;
  code: string;
  name: string;
  person_type: string;
  document_number: string;
  phone: string | null;
  email: string | null;
  is_active: boolean;
  created_at: Date | string;
  type_code: string | null;
  type_name: string | null;
  representative_id: string | null;
  representative_name: string | null;
  representative_is_partner: boolean | null;
  network_count: string | number;
  indications_total: string | number;
  indications_month: string | number;
  last_indication_at: Date | string | null;
  invite_signups: string | number;
  invite_approved: string | number;
}

const iso = (value: Date | string | null): string | null =>
  value === null ? null : new Date(value).toISOString();

@Injectable()
export class PartnersService {
  public constructor(private readonly em: EntityManager) {}

  /**
   * F29: parceiros (quem indica) com representante, produtos, rede e indicações.
   * `active`: true só ativos, false só inativos, null todos.
   */
  public async list(active: boolean | null = true): Promise<PartnerSummary[]> {
    const conn = this.em.getConnection();
    const rows: PartnerRow[] = await conn.execute(
      `SELECT c.id, c.code, c.name, c.person_type, c.document_number, c.phone, c.email,
              c.is_active, c.created_at,
              s.code AS type_code, s.name AS type_name,
              r.id AS representative_id, r.name AS representative_name,
              (r.class_id = k.id) AS representative_is_partner,
              (SELECT count(*) FROM clients n
                 WHERE n.master_agent_id = c.id AND n.is_active AND n.class_id = k.id)
                AS network_count,
              (SELECT count(*) FROM credit_proposals p WHERE p.partner_id = c.id) AS indications_total,
              (SELECT count(*) FROM credit_proposals p
                 WHERE p.partner_id = c.id
                   AND p.created_at >= date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')
                                       AT TIME ZONE 'America/Sao_Paulo') AS indications_month,
              (SELECT max(p.created_at) FROM credit_proposals p WHERE p.partner_id = c.id)
                AS last_indication_at,
              (SELECT count(*) FROM leads l WHERE l.inviter_id = c.id) AS invite_signups,
              (SELECT count(*) FROM leads l WHERE l.inviter_id = c.id AND l.client_id IS NOT NULL)
                AS invite_approved
         FROM clients c
         JOIN client_classes k ON k.id = c.class_id AND k.code = ?
         LEFT JOIN client_subclasses s ON s.id = c.subclass_id
         LEFT JOIN clients r ON r.id = c.master_agent_id
        WHERE (?::boolean IS NULL OR c.is_active = ?::boolean)
        ORDER BY c.name`,
      [PARTNER_CLASS_CODE, active, active],
    );
    const lines: { client_id: string; code: string; name: string }[] = await conn.execute(
      `SELECT l.client_id, ps.code, ps.name
         FROM client_product_lines l
         JOIN product_subclasses ps ON ps.id = l.product_subclass_id
        ORDER BY ps.code`,
    );
    const linesByPartner = new Map<string, { code: string; name: string }[]>();
    for (const line of lines) {
      const list = linesByPartner.get(line.client_id) ?? [];
      list.push({ code: line.code, name: line.name });
      linesByPartner.set(line.client_id, list);
    }
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      personType: row.person_type,
      documentNumber: row.document_number,
      phone: row.phone,
      email: row.email,
      isActive: row.is_active,
      createdAt: iso(row.created_at) as string,
      type: row.type_code ? { code: row.type_code, name: row.type_name ?? '' } : null,
      representative: row.representative_id
        ? {
            id: row.representative_id,
            name: row.representative_name ?? '',
            isPartner: row.representative_is_partner === true,
          }
        : null,
      productLines: linesByPartner.get(row.id) ?? [],
      networkCount: Number(row.network_count),
      indicationsTotal: Number(row.indications_total),
      indicationsMonth: Number(row.indications_month),
      lastIndicationAt: iso(row.last_indication_at),
      inviteSignups: Number(row.invite_signups),
      inviteApproved: Number(row.invite_approved),
    }));
  }

  /** F29: um parceiro, com os mesmos números da lista. */
  public async findOne(id: string): Promise<PartnerSummary> {
    const partner: PartnerSummary | undefined = (await this.list(null)).find((p) => p.id === id);
    if (!partner) throw new NotFoundException('Parceiro não encontrado');
    return partner;
  }

  /** F29: propostas que o parceiro indicou, da mais nova para a mais antiga. */
  public async indications(id: string): Promise<PartnerIndication[]> {
    const rows: {
      id: string;
      code: number | null;
      client_name: string;
      line_name: string | null;
      status: string;
      requested_amount: string;
      health: boolean;
      created_at: Date | string;
    }[] = await this.em.getConnection().execute(
      `SELECT p.id, p.code, c.name AS client_name, ps.name AS line_name, p.status,
              p.requested_amount, (p.health_quote IS NOT NULL) AS health, p.created_at
         FROM credit_proposals p
         JOIN clients c ON c.id = p.client_id
         LEFT JOIN product_subclasses ps ON ps.id = p.product_subclass_id
        WHERE p.partner_id = ?
        ORDER BY p.created_at DESC
        LIMIT 200`,
      [id],
    );
    return rows.map((row) => ({
      id: row.id,
      code: row.code === null ? null : Number(row.code),
      clientName: row.client_name,
      lineName: row.line_name,
      status: row.status,
      requestedAmount: String(row.requested_amount),
      health: row.health,
      createdAt: iso(row.created_at) as string,
    }));
  }

  /** F54: por telefone, porque uma tentativa bloqueada não chega a virar proposta. */
  public async botActivity(id: string): Promise<PartnerBotActivity> {
    const conn = this.em.getConnection();
    const [partner]: { phone: string | null }[] = await conn.execute(
      'SELECT phone FROM clients WHERE id = ?',
      [id],
    );
    if (!partner) throw new NotFoundException('Parceiro não encontrado');

    const lastEight = (column: string): string =>
      `right(regexp_replace(coalesce(${column}, ''), '\\D', '', 'g'), 8)`;
    const key: string = partner.phone ? Phone.lastEight(partner.phone) : '';
    const mine = (row: { phone: string }): boolean => Phone.matches(row.phone, partner.phone);

    const messages: {
      id: string;
      phone: string;
      direction: 'IN' | 'OUT';
      text: string;
      created_at: Date | string;
    }[] =
      key.length === 8
        ? await conn.execute(
            `SELECT id, phone, direction, text, created_at FROM bot_messages
              WHERE ${lastEight('phone')} = ?
              ORDER BY created_at DESC, id DESC LIMIT ${BOT_MESSAGES_LIMIT}`,
            [key],
          )
        : [];
    const blocked: {
      phone: string;
      document_number: string;
      attempts: string | number;
      last_at: Date | string;
    }[] =
      key.length === 8
        ? await conn.execute(
            `SELECT phone, document_number, count(*) AS attempts, max(created_at) AS last_at
               FROM consultation_logs
              WHERE outcome = 'DUPLICATE' AND ${lastEight('phone')} = ?
              GROUP BY phone, document_number ORDER BY last_at DESC LIMIT 50`,
            [key],
          )
        : [];
    const details = await this.blockedDetails(
      id,
      blocked.map((row) => row.document_number),
    );
    const phones: { phone: string; clients: string[] }[] = await conn.execute(
      `SELECT min(p.responsible_phone) AS phone, json_agg(DISTINCT c.name) AS clients
         FROM credit_proposals p JOIN clients c ON c.id = p.client_id
        WHERE p.partner_id = ? AND p.responsible_phone IS NOT NULL
        GROUP BY ${lastEight('p.responsible_phone')}
       HAVING count(DISTINCT p.client_id) > 1 OR ${lastEight('p.responsible_phone')} = ?
        ORDER BY count(DISTINCT p.client_id) DESC LIMIT 50`,
      [id, key],
    );

    return {
      messages: messages
        .filter(mine)
        .reverse()
        .map((row) => ({
          id: row.id,
          at: iso(row.created_at) as string,
          direction: row.direction,
          text: row.text,
        })),
      blocked: blocked.filter(mine).map((row) => ({
        document: row.document_number,
        attempts: Number(row.attempts),
        lastAt: iso(row.last_at) as string,
        client: details.get(row.document_number)?.client ?? null,
        release: details.get(row.document_number)?.release ?? null,
      })),
      phones: phones.map((row) => ({
        phone: row.phone,
        clients: row.clients,
        ownPhone: mine(row),
      })),
    };
  }

  /** F55: o cadastro de cada CPF ou CNPJ bloqueado e a última liberação para o parceiro. */
  private async blockedDetails(
    partnerId: string,
    documents: string[],
  ): Promise<Map<string, Pick<PartnerBotActivity['blocked'][number], 'client' | 'release'>>> {
    if (documents.length === 0) return new Map();
    const rows: {
      document_number: string;
      client_id: string;
      client_name: string;
      is_partner: boolean | null;
      agent_name: string | null;
      release_id: string | null;
      released_at: Date | string | null;
      released_by: string | null;
      transferred: boolean | null;
      used_at: Date | string | null;
      proposal_id: string | null;
    }[] = await this.em.getConnection().execute(
      `SELECT c.document_number, c.id AS client_id, c.name AS client_name,
              (k.code = '${PARTNER_CLASS_CODE}') AS is_partner, a.name AS agent_name,
              r.id AS release_id, r.created_at AS released_at, u.name AS released_by,
              r.transferred, r.used_at, r.proposal_id
         FROM clients c
         LEFT JOIN client_classes k ON k.id = c.class_id
         LEFT JOIN clients a ON a.id = c.master_agent_id
         LEFT JOIN LATERAL (
           SELECT * FROM indication_releases ir
            WHERE ir.client_id = c.id AND ir.partner_id = ? AND ir.cancelled_at IS NULL
            ORDER BY ir.created_at DESC LIMIT 1
         ) r ON TRUE
         LEFT JOIN users u ON u.id = r.released_by
        WHERE c.is_active AND c.document_number IN (${documents.map(() => '?').join(', ')})`,
      [partnerId, ...documents],
    );
    return new Map(
      rows.map((row) => [
        row.document_number,
        {
          client: {
            id: row.client_id,
            name: row.client_name,
            isPartner: row.is_partner === true,
            agentName: row.agent_name,
          },
          release: row.release_id
            ? {
                id: row.release_id,
                at: iso(row.released_at) as string,
                by: row.released_by,
                transferred: row.transferred === true,
                usedAt: iso(row.used_at),
                proposalId: row.proposal_id,
              }
            : null,
        },
      ]),
    );
  }
}
