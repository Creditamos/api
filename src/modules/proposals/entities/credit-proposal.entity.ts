import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { Money } from '../../../value-objects/money.vo';
import type { HealthQuote } from '../../bot-flow/questionnaires/health';
import { Client } from '../../clients/entities/client.entity';
import { Operator } from '../../operators/entities/operator.entity';
import { Product } from '../../products/entities/product.entity';
import { ProductSubclass } from '../../products/entities/product-subclass.entity';
import { Supplier } from '../../suppliers/supplier.entity';

export type AssetType = '01' | '02' | '03' | '04' | '05';

export const ASSET_TYPE_LABELS: Record<AssetType, string> = {
  '01': 'Caminhão',
  '02': 'Carro',
  '03': 'Moto',
  '04': 'Implemento',
  '05': 'Outro',
};

/** F52: arquivo do documento do veículo enviado pelo parceiro no WhatsApp. */
export interface VehicleDocument {
  key: string;
  name: string;
  mimeType: string;
  size: number;
  at: string;
}

interface CreditProposalProps {
  client: Client;
  product?: Product;
  productSubclass?: ProductSubclass;
  supplier?: Supplier;
  partner?: Client;
  requestedAmount: Money;
  preApprovedLimit?: Money;
  status?: string;
  operator?: Operator;
  externalKey?: string;
  assetType?: AssetType;
  licensePlate?: string;
  downPayment?: Money;
  responsibleName?: string;
  responsibleCpf?: string;
  responsibleBirthDate?: string;
  responsiblePhone?: string;
  responsibleEmail?: string;
  acceptanceToken?: string;
  acceptedAt?: Date;
  partnerAcceptedAt?: Date;
  portalResponse?: Record<string, unknown>;
}

@Entity({ tableName: 'credit_proposals' })
export class CreditProposal {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  /** P48: número curto e único (sequência do banco), exibido como "#123". */
  @Property({ type: 'integer', defaultRaw: "nextval('credit_proposals_code_seq')", unique: true })
  public code?: number;

  @ManyToOne(() => Client, { joinColumn: 'client_id' })
  public client!: Client;

  @ManyToOne(() => Client, { joinColumn: 'partner_id', nullable: true })
  public partner?: Client;

  @ManyToOne(() => Product, { joinColumn: 'product_id', nullable: true })
  public product?: Product;

  /** F17: linha de produto escolhida na indicação (CDC, Refinanciamento…). */
  @ManyToOne(() => ProductSubclass, { joinColumn: 'product_subclass_id', nullable: true })
  public productSubclass?: ProductSubclass;

  /**
   * Supplier responsável pela proposta. Proposals criadas pelo bot de WhatsApp
   * não elegem produto, então o roteamento para o operador regional usa esta
   * coluna diretamente.
   */
  @ManyToOne(() => Supplier, { joinColumn: 'supplier_id', nullable: true })
  public supplier?: Supplier;

  @ManyToOne(() => Operator, { joinColumn: 'operator_id', nullable: true })
  public operator?: Operator;

  @Property({ type: 'decimal', precision: 15, scale: 2 })
  public requestedAmount!: string;

  @Property({ type: 'decimal', precision: 15, scale: 2, nullable: true })
  public preApprovedLimit?: string;

  @Property({ type: 'string', length: 50, default: 'PENDING' })
  public status: string = 'PENDING';

  /** F16: valor aprovado pelo banco (decimal em texto, como `requestedAmount`). */
  @Property({ type: 'decimal', precision: 15, scale: 2, nullable: true })
  public approvedAmount?: string;

  /** F16: documentos que o operador pediu (etapa "Documentos pendentes"). */
  @Property({ type: 'string', length: 1000, nullable: true })
  public pendingDocuments?: string;

  @Property({ type: 'string', length: 64, nullable: true, unique: true })
  public externalKey?: string;

  @Property({ type: 'string', length: 2, nullable: true })
  public assetType?: string;

  @Property({ type: 'string', length: 20, nullable: true })
  public licensePlate?: string;

  // ── F14: Refinanciamento (só veículo quitado) ──
  @Property({ type: 'boolean', nullable: true })
  public vehiclePaidOff?: boolean;

  /** No nome de quem está o veículo: o cliente (ou a empresa) ou um parente de 1º grau. */
  @Property({ type: 'string', length: 20, nullable: true })
  public vehicleOwner?: 'CLIENT' | 'RELATIVE';

  @Property({ type: 'string', length: 120, nullable: true })
  public vehicleModel?: string;

  @Property({ type: 'smallint', nullable: true })
  public vehicleYear?: number;

  /** Valor estimado do veículo (mercado ou FIPE); o valor pedido é `requestedAmount`. */
  @Property({ type: 'decimal', precision: 15, scale: 2, nullable: true })
  public vehicleValue?: string;

  /** F52: fotos ou PDF do documento do veículo; arquivos privados em `proposals/<id>/`. */
  @Property({ type: 'json', nullable: true })
  public vehicleDocuments?: VehicleDocument[];

  /** F24 (D15): respostas do Seguro Saúde para a cotação (sem valor pedido). */
  @Property({ type: 'json', nullable: true })
  public healthQuote?: HealthQuote;

  /** F24: cotação (PDF) anexada pelo operador; arquivo privado em `proposals/<id>/`. */
  @Property({ type: 'string', length: 500, nullable: true, hidden: true })
  public quoteDocumentKey?: string;

  @Property({ type: 'string', length: 255, nullable: true })
  public quoteDocumentName?: string;

  @Property({ type: 'timestamptz', nullable: true })
  public quoteDocumentAt?: Date;

  @Property({ type: 'decimal', precision: 15, scale: 2, nullable: true })
  public downPayment?: string;

  @Property({ type: 'string', length: 255, nullable: true })
  public responsibleName?: string;

  @Property({ type: 'string', length: 11, nullable: true })
  public responsibleCpf?: string;

  /** F28: data de nascimento (AAAA-MM-DD) do sócio ou administrador, na indicação de PJ. */
  @Property({ type: 'date', nullable: true })
  public responsibleBirthDate?: string;

  @Property({ type: 'string', length: 20, nullable: true })
  public responsiblePhone?: string;

  @Property({ type: 'string', length: 255, nullable: true })
  public responsibleEmail?: string;

  @Property({ type: 'string', length: 64, nullable: true, unique: true })
  public acceptanceToken?: string;

  @Property({ type: 'timestamptz', nullable: true })
  public acceptedAt?: Date;

  /** Imagem da assinatura usada no aceite (storage privado; o painel baixa pela API). */
  @Property({ type: 'string', length: 255, nullable: true })
  public acceptanceSignatureKey?: string;

  @Property({ type: 'json', nullable: true })
  public portalResponse?: Record<string, unknown>;

  @Property({ type: 'timestamptz', nullable: true })
  public partnerAcceptedAt?: Date;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public updatedAt: Date = new Date();

  private constructor() {}

  public static create(props: CreditProposalProps): CreditProposal {
    const proposal: CreditProposal = new this();

    proposal.client = props.client;
    proposal.partner = props.partner;
    proposal.product = props.product;
    proposal.productSubclass = props.productSubclass ?? props.product?.subclass;
    proposal.supplier = props.supplier ?? props.product?.supplier;
    proposal.requestedAmount = props.requestedAmount.toString();
    proposal.preApprovedLimit = props.preApprovedLimit?.toString();
    proposal.status = props.status ?? 'PENDING';
    proposal.operator = props.operator;
    proposal.externalKey = props.externalKey;
    proposal.assetType = props.assetType;
    proposal.licensePlate = props.licensePlate;
    proposal.downPayment = props.downPayment?.toString();
    proposal.responsibleName = props.responsibleName;
    proposal.responsibleCpf = props.responsibleCpf;
    proposal.responsibleBirthDate = props.responsibleBirthDate;
    proposal.responsiblePhone = props.responsiblePhone;
    proposal.responsibleEmail = props.responsibleEmail;
    proposal.acceptanceToken = props.acceptanceToken;
    proposal.acceptedAt = props.acceptedAt;
    proposal.partnerAcceptedAt = props.partnerAcceptedAt;
    proposal.portalResponse = props.portalResponse;

    return proposal;
  }

  public getRequestedAmount(): Money {
    return Money.create(this.requestedAmount);
  }

  public getDownPayment(): Money | null {
    return this.downPayment ? Money.create(this.downPayment) : null;
  }

  public setRequestedAmount(amount: Money): void {
    this.requestedAmount = amount.toString();
    this.updatedAt = new Date();
  }
}
