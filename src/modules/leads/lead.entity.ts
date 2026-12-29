import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';

export const LEAD_KINDS = [
  'CONTACT',
  'PARTNER',
  'DEALER',
  'FLEET',
  'ASSOCIATION',
  'FINANCING',
] as const;
export type LeadKind = (typeof LEAD_KINDS)[number];

export const LEAD_STATUSES = ['NEW', 'IN_PROGRESS', 'DONE', 'DISCARDED'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export type LeadPersonType = 'INDIVIDUAL' | 'CORPORATE';

/** Campo extra do formulário, com o rótulo que o visitante viu. */
export interface LeadField {
  name: string;
  label: string;
  value: string;
}

/**
 * F60: o que a equipe escolheu ao aprovar um contato do Link 1. O parceiro só
 * é criado com isso quando o Link 2 volta preenchido.
 */
export interface LeadRegistrationApproval {
  subclassId: string;
  name: string;
  masterAgentId: string | null;
  productLineIds: string[];
  approvedBy?: string;
  approvedAt: string;
}

/** Documento anexado ao formulário, já salvo no storage. */
export interface LeadDocument {
  field: string;
  label: string;
  fileName: string;
  url: string;
  mimeType: string;
  size: number;
}

interface LeadProps {
  kind: LeadKind;
  personType?: LeadPersonType;
  name: string;
  email?: string;
  phone: string;
  documentNumber?: string;
  message?: string;
  fields: LeadField[];
  sourcePage?: string;
  inviteLinkId?: string;
  inviterId?: string;
}

/**
 * Contato ou cadastro enviado por um formulário da landing (contato, parceiro,
 * concessionária, transportadora, associação ou pedido de financiamento).
 * A equipe trata cada um no painel, mudando o status e anotando o atendimento.
 */
@Entity({ tableName: 'leads' })
export class Lead {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @Property({ type: 'string', length: 20 })
  public kind!: LeadKind;

  @Property({ type: 'string', length: 20, default: 'NEW' })
  public status: LeadStatus = 'NEW';

  @Property({ type: 'string', length: 20, nullable: true })
  public personType?: LeadPersonType;

  @Property({ type: 'string', length: 255 })
  public name!: string;

  @Property({ type: 'string', length: 255, nullable: true })
  public email?: string;

  @Property({ type: 'string', length: 20 })
  public phone!: string;

  @Property({ type: 'string', length: 20, nullable: true })
  public documentNumber?: string;

  @Property({ type: 'text', nullable: true })
  public message?: string;

  @Property({ type: 'json' })
  public fields: LeadField[] = [];

  @Property({ type: 'json' })
  public documents: LeadDocument[] = [];

  @Property({ type: 'string', length: 200, nullable: true })
  public sourcePage?: string;

  @Property({ type: 'text', nullable: true })
  public notes?: string;

  /** F30/F31: link de convite pelo qual o cadastro chegou. */
  @Property({ type: 'uuid', nullable: true })
  public inviteLinkId?: string | null;

  /** F30: parceiro que convidou (vazio no convite da Creditamos e no site). */
  @Property({ type: 'uuid', nullable: true })
  public inviterId?: string | null;

  /** F60: código do Link 2, enviado ao contato aprovado sem CPF/CNPJ. */
  @Property({ type: 'string', length: 64, nullable: true })
  public registrationToken?: string | null;

  @Property({ type: 'json', nullable: true })
  public registrationApproval?: LeadRegistrationApproval | null;

  @Property({ type: 'timestamptz', nullable: true })
  public registrationSentAt?: Date | null;

  @Property({ type: 'timestamptz', nullable: true })
  public registrationCompletedAt?: Date | null;

  /** Cliente criado quando a equipe aprova o cadastro como parceiro. */
  @Property({ type: 'uuid', nullable: true })
  public clientId?: string | null;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP', onUpdate: () => new Date() })
  public updatedAt: Date = new Date();

  private constructor() {}

  public static create(props: LeadProps): Lead {
    const lead: Lead = new this();
    lead.kind = props.kind;
    lead.personType = props.personType;
    lead.name = props.name;
    lead.email = props.email;
    lead.phone = props.phone;
    lead.documentNumber = props.documentNumber;
    lead.message = props.message;
    lead.fields = props.fields;
    lead.sourcePage = props.sourcePage;
    lead.inviteLinkId = props.inviteLinkId ?? null;
    lead.inviterId = props.inviterId ?? null;
    return lead;
  }
}
