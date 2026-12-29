import { randomBytes } from 'node:crypto';
import { EntityManager } from '@mikro-orm/postgresql';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { inviteUrl, registrationUrl } from '../../../common/config/acceptance.config';
import { Phone } from '../../../value-objects/phone.vo';
import { BotMessage } from '../../bot-flow/entities/bot-message.entity';
import {
  registration_done_message,
  registration_link_message,
} from '../../bot-flow/messages/bot-messages';
import type { ClientResponse } from '../../clients/dto/client-response.dto';
import { Client } from '../../clients/entities/client.entity';
import { ClientClass } from '../../clients/entities/client-class.entity';
import { ClientSubclass } from '../../clients/entities/client-subclass.entity';
import { ClientsService } from '../../clients/services/clients.service';
import { ProductLinesService } from '../../clients/services/product-lines.service';
import { Lead } from '../../leads/lead.entity';
import { WhatsappProvider } from '../../whatsapp/providers/whatsapp.provider';
import { type InviteEventType, PartnerInviteEvent } from '../entities/partner-invite-event.entity';
import { PartnerInviteLink } from '../entities/partner-invite-link.entity';

/** Classe dos parceiros no cadastro de clientes. */
const PARTNER_CLASS_CODE = '2';

/** Números de uma versão do link ou do convite todo. */
export interface InviteMetrics {
  opens: number;
  expiredOpens: number;
  signups: number;
  approved: number;
}

export interface InviteLinkVersion extends InviteMetrics {
  id: string;
  token: string;
  url: string;
  status: 'ACTIVE' | 'REVOKED';
  createdBy: string | null;
  createdAt: Date;
  revokedAt: Date | null;
}

/** Convite de um parceiro (ou da Creditamos) como o painel vê. */
export interface InviteSummary {
  partnerId: string | null;
  /** Link em uso; `null` enquanto a equipe não gerou nenhum. */
  current: InviteLinkVersion | null;
  /** Quantas vezes o link foi gerado ou renovado. */
  generated: number;
  totals: InviteMetrics;
  /** Todas as versões, da mais nova para a mais antiga. */
  versions: InviteLinkVersion[];
}

/** O que a página pública do convite mostra (nada além do nome de quem convida). */
export interface PublicInvite {
  status: 'ACTIVE' | 'EXPIRED';
  /** Nome de quem convida; `null` no convite da Creditamos. */
  inviterName: string | null;
}

/** F60: Link 2 de um contato aprovado sem CPF/CNPJ. */
export interface RegistrationLinkInfo {
  url: string;
  sentAt: Date | null;
  /** O WhatsApp aceitou a mensagem com o link. */
  sent: boolean;
}

/**
 * Resultado de "Aprovar como parceiro": o parceiro criado (contato que já
 * trouxe CPF/CNPJ) ou o Link 2 enviado (contato do Link 1).
 */
export interface ApprovalResult {
  client: ClientResponse | null;
  registration: RegistrationLinkInfo | null;
}

export interface ApprovePartnerInput {
  subclassId: string;
  personType?: 'INDIVIDUAL' | 'CORPORATE';
  documentNumber?: string;
  name?: string;
  /** Representante; `undefined` usa quem convidou, `null` deixa sem representante. */
  masterAgentId?: string | null;
  /** Linhas de produto; `undefined` copia as de quem convidou. */
  productLineIds?: string[];
}

/** Cliente que já tem o mesmo CPF/CNPJ ou telefone do cadastro. */
export interface LeadDuplicate {
  id: string;
  code: string;
  name: string;
  isPartner: boolean;
  match: 'document' | 'phone';
}

/** Navegadores de prévia de link (WhatsApp, redes sociais) não contam como abertura. */
const PREVIEW_AGENT =
  /whatsapp|facebookexternalhit|telegrambot|twitterbot|slackbot|bot\b|crawler|spider/i;

export function isPreviewAgent(userAgent?: string): boolean {
  return !!userAgent && PREVIEW_AGENT.test(userAgent);
}

function newToken(): string {
  return randomBytes(9).toString('base64url');
}

const EMPTY_METRICS: InviteMetrics = { opens: 0, expiredOpens: 0, signups: 0, approved: 0 };

/**
 * F30/F31: links de convite para novos parceiros. Cada parceiro tem um link
 * próprio, e a Creditamos tem o dela (`partnerId` nulo). Quem se cadastra pelo
 * link chega em Contatos já ligado a quem convidou; a equipe aprova e o
 * cadastro vira parceiro, com o representante e os produtos de quem convidou
 * (D16, opção 1).
 */
@Injectable()
export class InvitesService {
  private readonly logger: Logger = new Logger(InvitesService.name);

  public constructor(
    private readonly em: EntityManager,
    private readonly clients: ClientsService,
    private readonly productLines: ProductLinesService,
    private readonly whatsapp: WhatsappProvider,
  ) {}

  public async summary(partnerId: string | null): Promise<InviteSummary> {
    if (partnerId) await this.assertPartner(partnerId);
    const links: PartnerInviteLink[] = await this.em.find(
      PartnerInviteLink,
      { partnerId },
      { orderBy: { createdAt: 'DESC' } },
    );
    const metrics: Map<string, InviteMetrics> = await this.metricsByLink(links.map((l) => l.id));
    const versions: InviteLinkVersion[] = links.map((link) => ({
      id: link.id,
      token: link.token,
      url: inviteUrl(link.token),
      status: link.status,
      createdBy: link.createdBy ?? null,
      createdAt: link.createdAt,
      revokedAt: link.revokedAt ?? null,
      ...(metrics.get(link.id) ?? EMPTY_METRICS),
    }));
    const totals: InviteMetrics = versions.reduce(
      (sum, v) => ({
        opens: sum.opens + v.opens,
        expiredOpens: sum.expiredOpens + v.expiredOpens,
        signups: sum.signups + v.signups,
        approved: sum.approved + v.approved,
      }),
      { ...EMPTY_METRICS },
    );
    return {
      partnerId,
      current: versions.find((v) => v.status === 'ACTIVE') ?? null,
      generated: versions.length,
      totals,
      versions,
    };
  }

  /** Gera o link (ou um novo, revogando o anterior). */
  public async renew(partnerId: string | null, actor: string): Promise<InviteSummary> {
    if (partnerId) await this.assertPartner(partnerId);
    await this.em.transactional(async (em) => {
      const active: PartnerInviteLink[] = await em.find(PartnerInviteLink, {
        partnerId,
        status: 'ACTIVE',
      });
      for (const link of active) {
        link.status = 'REVOKED';
        link.revokedAt = new Date();
      }
      await em.flush();
      const link: PartnerInviteLink = new PartnerInviteLink();
      link.partnerId = partnerId;
      link.token = newToken();
      link.createdBy = actor.slice(0, 255);
      em.persist(link);
    });
    this.logger.log(`Link de convite gerado (${partnerId ?? 'Creditamos'}) por ${actor}`);
    return this.summary(partnerId);
  }

  /** Página pública: conta a abertura (menos as prévias de link) e diz quem convida. */
  public async open(token: string, userAgent?: string): Promise<PublicInvite> {
    const link: PartnerInviteLink | null = await this.em.findOne(PartnerInviteLink, { token });
    if (!link) throw new NotFoundException('Convite não encontrado');
    const status: PublicInvite['status'] = link.status === 'ACTIVE' ? 'ACTIVE' : 'EXPIRED';
    if (!isPreviewAgent(userAgent)) {
      await this.record(link.id, status === 'ACTIVE' ? 'OPEN' : 'EXPIRED_OPEN');
    }
    const inviter: Client | null = link.partnerId
      ? await this.em.findOne(Client, { id: link.partnerId })
      : null;
    return { status, inviterName: inviter?.name ?? null };
  }

  /**
   * Cadastro enviado pela página do convite: devolve o link e quem convidou
   * para gravar no contato. Link renovado ou inexistente é recusado.
   */
  public async resolveForSignup(
    token: string,
  ): Promise<{ linkId: string; inviterId: string | null }> {
    const link: PartnerInviteLink | null = await this.em.findOne(PartnerInviteLink, { token });
    if (link?.status !== 'ACTIVE') {
      throw new BadRequestException('invite expired');
    }
    return { linkId: link.id, inviterId: link.partnerId ?? null };
  }

  public async recordSignup(linkId: string): Promise<void> {
    await this.record(linkId, 'SIGNUP');
  }

  /** Clientes com o mesmo CPF/CNPJ ou telefone do contato (aviso de duplicado). */
  public async duplicatesOf(lead: {
    documentNumber?: string | null;
    phone: string;
  }): Promise<LeadDuplicate[]> {
    const phone: string = lead.phone.replace(/\D/g, '').slice(-10);
    const rows: {
      id: string;
      code: string;
      name: string;
      is_partner: boolean;
      by_document: boolean;
    }[] = await this.em.getConnection().execute(
      `select c.id, c.code, c.name, (k.code = ?) as is_partner,
              (c.document_number = ?) as by_document
         from clients c
         left join client_classes k on k.id = c.class_id
        where c.document_number = ?
           or (length(?) = 10 and right(regexp_replace(coalesce(c.phone, ''), '\\D', '', 'g'), 10) = ?)
        order by c.created_at
        limit 5`,
      [PARTNER_CLASS_CODE, lead.documentNumber ?? '', lead.documentNumber ?? '', phone, phone],
    );
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      isPartner: !!row.is_partner,
      match: row.by_document ? 'document' : 'phone',
    }));
  }

  /**
   * "Aprovar como parceiro" no painel. O contato que já trouxe CPF/CNPJ (os
   * cadastros antigos, completos) vira parceiro na hora. O do Link 1 (F59),
   * sem CPF/CNPJ, recebe o Link 2 pelo WhatsApp (F60): a escolha da equipe fica
   * guardada e o parceiro só é criado quando o Link 2 volta preenchido. Assim
   * ele não indica antes de terminar o cadastro.
   */
  public async approve(
    leadId: string,
    input: ApprovePartnerInput,
    actor?: string,
  ): Promise<ApprovalResult> {
    const lead: Lead | null = await this.em.findOne(Lead, { id: leadId });
    if (!lead) throw new NotFoundException('Contato não encontrado');
    if (input.documentNumber || lead.documentNumber) {
      return { client: await this.approvePartner(leadId, input), registration: null };
    }
    if (lead.clientId) throw new ConflictException('Este contato já virou parceiro.');
    if (lead.registrationCompletedAt) {
      throw new ConflictException('Este contato já completou o cadastro.');
    }

    const subclass: ClientSubclass | null = await this.em.findOne(
      ClientSubclass,
      { id: input.subclassId },
      { populate: ['class'] },
    );
    if (subclass?.class?.code !== PARTNER_CLASS_CODE) {
      throw new BadRequestException('Tipo de parceiro inválido.');
    }
    const masterAgentId: string | null =
      input.masterAgentId === undefined ? (lead.inviterId ?? null) : input.masterAgentId;
    if (masterAgentId) await this.assertPartner(masterAgentId);
    const productLineIds: string[] =
      input.productLineIds ??
      (lead.inviterId ? (await this.productLines.list(lead.inviterId)).map((l) => l.id) : []);

    if (input.personType) lead.personType = input.personType;
    lead.registrationApproval = {
      subclassId: subclass.id,
      name: (input.name ?? lead.name).trim(),
      masterAgentId,
      productLineIds,
      approvedBy: actor,
      approvedAt: new Date().toISOString(),
    };
    lead.status = 'IN_PROGRESS';
    return { client: null, registration: await this.sendRegistrationLink(lead) };
  }

  /** F60: "Reenviar Link 2". Gera um código novo; o anterior deixa de valer. */
  public async resendRegistration(leadId: string): Promise<RegistrationLinkInfo> {
    const lead: Lead | null = await this.em.findOne(Lead, { id: leadId });
    if (!lead) throw new NotFoundException('Contato não encontrado');
    if (!lead.registrationApproval || lead.registrationCompletedAt || lead.clientId) {
      throw new BadRequestException('Este contato não está aguardando o Link 2.');
    }
    return this.sendRegistrationLink(lead);
  }

  /**
   * F60: o Link 2 voltou com CPF/CNPJ e documentos (já gravados no contato).
   * Cria o parceiro com o que a equipe escolheu na aprovação e avisa no
   * WhatsApp que ele já pode indicar.
   */
  public async finishRegistration(lead: Lead): Promise<ClientResponse> {
    const approval = lead.registrationApproval;
    if (!approval || !lead.documentNumber) {
      throw new BadRequestException('Este contato não está aguardando o Link 2.');
    }
    const client: ClientResponse = await this.approvePartner(lead.id, {
      subclassId: approval.subclassId,
      personType: lead.personType,
      documentNumber: lead.documentNumber,
      name: approval.name,
      masterAgentId: approval.masterAgentId,
      productLineIds: approval.productLineIds,
    });
    lead.registrationCompletedAt = new Date();
    await this.em.flush();
    const text: string = registration_done_message(approval.name);
    if (await this.whatsapp.sendMessage(lead.phone, text)) {
      this.em.persist(
        BotMessage.create({ phone: Phone.canonical(lead.phone), direction: 'OUT', text }),
      );
      await this.em.flush();
    }
    return client;
  }

  private async sendRegistrationLink(lead: Lead): Promise<RegistrationLinkInfo> {
    lead.registrationToken = randomBytes(24).toString('base64url');
    await this.em.flush();
    const url: string = registrationUrl(lead.registrationToken);
    const text: string = registration_link_message(
      lead.registrationApproval?.name ?? lead.name,
      url,
    );
    const sent: boolean = await this.whatsapp.sendMessage(lead.phone, text);
    if (sent) {
      lead.registrationSentAt = new Date();
      this.em.persist(
        BotMessage.create({ phone: Phone.canonical(lead.phone), direction: 'OUT', text }),
      );
      await this.em.flush();
    } else {
      this.logger.warn(`Link 2 do contato ${lead.id} não foi enviado pelo WhatsApp`);
    }
    return { url, sentAt: lead.registrationSentAt ?? null, sent };
  }

  /** "Aprovar como parceiro": cria o parceiro a partir do contato. */
  public async approvePartner(leadId: string, input: ApprovePartnerInput): Promise<ClientResponse> {
    const lead: Lead | null = await this.em.findOne(Lead, { id: leadId });
    if (!lead) throw new NotFoundException('Contato não encontrado');
    if (lead.clientId) throw new ConflictException('Este contato já virou parceiro.');

    const documentNumber: string = (input.documentNumber ?? lead.documentNumber ?? '').replace(
      /\D/g,
      '',
    );
    if (!documentNumber) throw new BadRequestException('Informe o CPF ou CNPJ do parceiro.');
    const personType: 'INDIVIDUAL' | 'CORPORATE' =
      input.personType ??
      (lead.personType as 'INDIVIDUAL' | 'CORPORATE' | undefined) ??
      (documentNumber.length === 14 ? 'CORPORATE' : 'INDIVIDUAL');

    const duplicates: LeadDuplicate[] = await this.duplicatesOf({
      documentNumber,
      phone: lead.phone,
    });
    const sameDocument: LeadDuplicate | undefined = duplicates.find((d) => d.match === 'document');
    if (sameDocument) {
      throw new ConflictException(
        `Já existe um cliente com este CPF/CNPJ: ${sameDocument.code} ${sameDocument.name}.`,
      );
    }

    const partnerClass: ClientClass | null = await this.em.findOne(ClientClass, {
      code: PARTNER_CLASS_CODE,
    });
    if (!partnerClass) throw new BadRequestException('Classe de parceiro não cadastrada.');

    const masterAgentId: string | null =
      input.masterAgentId === undefined ? (lead.inviterId ?? null) : input.masterAgentId;
    const productLineIds: string[] =
      input.productLineIds ??
      (lead.inviterId ? (await this.productLines.list(lead.inviterId)).map((l) => l.id) : []);

    const client: ClientResponse = await this.clients.create({
      class_id: partnerClass.id,
      subclass_id: input.subclassId,
      master_agent_id: masterAgentId ?? undefined,
      person_type: personType,
      document_number: documentNumber,
      name: (input.name ?? lead.name).trim(),
      phone: lead.phone,
      email: lead.email ?? undefined,
    });
    if (productLineIds.length) await this.productLines.replace(client.id, productLineIds);

    lead.clientId = client.id;
    lead.status = 'DONE';
    await this.em.flush();
    this.logger.log(`Contato ${lead.id} aprovado como parceiro (${client.code})`);
    return client;
  }

  private async record(linkId: string, type: InviteEventType): Promise<void> {
    await this.em.fork().persist(PartnerInviteEvent.of(linkId, type)).flush();
  }

  private async metricsByLink(linkIds: string[]): Promise<Map<string, InviteMetrics>> {
    const result: Map<string, InviteMetrics> = new Map();
    if (!linkIds.length) return result;
    const placeholders: string = linkIds.map(() => '?').join(', ');
    const events: { link_id: string; type: InviteEventType; total: string }[] = await this.em
      .getConnection()
      .execute(
        `select link_id, type, count(*) as total from partner_invite_events
          where link_id in (${placeholders}) group by link_id, type`,
        linkIds,
      );
    const approved: { invite_link_id: string; total: string }[] = await this.em
      .getConnection()
      .execute(
        `select invite_link_id, count(*) as total from leads
          where client_id is not null and invite_link_id in (${placeholders})
          group by invite_link_id`,
        linkIds,
      );
    const get = (id: string): InviteMetrics => {
      let metrics: InviteMetrics | undefined = result.get(id);
      if (!metrics) {
        metrics = { ...EMPTY_METRICS };
        result.set(id, metrics);
      }
      return metrics;
    };
    for (const row of events) {
      const metrics: InviteMetrics = get(row.link_id);
      if (row.type === 'OPEN') metrics.opens = Number(row.total);
      if (row.type === 'EXPIRED_OPEN') metrics.expiredOpens = Number(row.total);
      if (row.type === 'SIGNUP') metrics.signups = Number(row.total);
    }
    for (const row of approved) get(row.invite_link_id).approved = Number(row.total);
    return result;
  }

  private async assertPartner(partnerId: string): Promise<void> {
    const found: number = await this.em.count(Client, {
      id: partnerId,
      class: { code: PARTNER_CLASS_CODE },
    });
    if (!found) throw new NotFoundException('Parceiro não encontrado');
  }
}
