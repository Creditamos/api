import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';

/** F52: chave da sessão com os arquivos do documento do veículo ainda não enviados. */
export const VEHICLE_DOCUMENTS_KEY: string = 'vehicleDocuments';

export type BotStep =
  | 'IDLE'
  | 'AWAITING_LINK'
  | 'AWAITING_TERM_ACCEPTANCE'
  | 'AWAITING_PARTNER_TERM'
  | 'AWAITING_PRODUCT'
  | 'AWAITING_PERSON_TYPE'
  | 'AWAITING_NAME'
  | 'AWAITING_TRADE_NAME'
  | 'AWAITING_CLIENT_CNPJ'
  | 'AWAITING_COMPANY_CONFIRMATION'
  | 'AWAITING_RESPONSIBLE_NAME'
  | 'AWAITING_RESPONSIBLE_CPF'
  | 'AWAITING_BIRTH_DATE'
  | 'AWAITING_RESPONSIBLE_PHONE'
  | 'AWAITING_RESPONSIBLE_EMAIL'
  | 'AWAITING_ASSET_TYPE'
  | 'AWAITING_VEHICLE_PAID'
  /** F52: foto ou PDF do documento do veículo (Refinanciamento). */
  | 'AWAITING_VEHICLE_DOCUMENT'
  | 'AWAITING_VEHICLE_OWNER'
  | 'AWAITING_LICENSE_PLATE'
  | 'AWAITING_VEHICLE_MODEL'
  | 'AWAITING_VEHICLE_YEAR'
  | 'AWAITING_VEHICLE_VALUE'
  | 'AWAITING_QUESTIONNAIRE'
  | 'AWAITING_AMOUNT'
  | 'AWAITING_DOWN_PAYMENT'
  | 'AWAITING_BANK_CODE'
  | 'AWAITING_AGENCY'
  | 'AWAITING_ACCOUNT'
  | 'CONFIRMATION'
  /** F49: no resumo, o parceiro escolhe o que corrigir. */
  | 'AWAITING_CORRECTION_FIELD'
  | 'OPERATOR_SELECT'
  | 'OPERATOR_DECISION'
  /** F17: o operador recusou e informa o motivo. */
  | 'OPERATOR_REJECT_REASON'
  /** F16: o operador digita a lista de documentos pendentes. */
  | 'OPERATOR_DOCUMENTS'
  /** F16: o operador digita o valor aprovado. */
  | 'OPERATOR_APPROVED_AMOUNT';

interface BotSessionProps {
  phone: string;
  documentNumber?: string;
  currentStep?: BotStep;
  tempData?: Record<string, unknown>;
  expiresAt?: Date;
  operatorId?: string;
}

@Entity({ tableName: 'bot_sessions' })
export class BotSession {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @Property({ type: 'string', length: 20, unique: true })
  public phone!: string;

  @Property({ type: 'string', length: 18, nullable: true })
  public documentNumber?: string;

  @Property({ type: 'uuid', nullable: true })
  public operatorId?: string;

  @Property({ type: 'string', length: 40 })
  public currentStep: BotStep = 'IDLE';

  @Property({ type: 'json', nullable: true })
  public tempData?: Record<string, unknown>;

  @Property({ type: 'timestamptz' })
  public expiresAt!: Date;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public updatedAt: Date = new Date();

  private constructor() {}

  public static create(props: BotSessionProps): BotSession {
    const session: BotSession = new this();

    session.phone = props.phone;
    session.documentNumber = props.documentNumber;
    session.currentStep = props.currentStep ?? 'IDLE';
    session.tempData = props.tempData;
    session.operatorId = props.operatorId;
    session.expiresAt = props.expiresAt ?? new Date(Date.now() + 10 * 60 * 1000);

    return session;
  }

  public setDocumentNumber(documentNumber: string): void {
    this.documentNumber = documentNumber;
    this.touch();
  }

  public setOperatorId(operatorId: string): void {
    this.operatorId = operatorId;
    this.touch();
  }

  public clearOperatorId(): void {
    this.operatorId = undefined;
    this.touch();
  }

  public setCurrentStep(step: BotStep): void {
    this.currentStep = step;
    this.touch();
  }

  public setExpiresAt(expiresAt: Date): void {
    this.expiresAt = expiresAt;
    this.touch();
  }

  public getTempDataKey<T = unknown>(key: string): T | undefined {
    if (!this.tempData) return undefined;
    return this.tempData[key] as T;
  }

  public setTempData<T>(key: string, value: T): void {
    this.tempData = this.tempData ?? {};
    (this.tempData as Record<string, unknown>)[key] = value;
    this.touch();
  }

  public clearTempDataKey(key: string): void {
    if (!this.tempData) return;
    delete this.tempData[key];
    this.touch();
  }

  public clearTempData(): void {
    this.tempData = undefined;
    this.touch();
  }

  public isExpired(): boolean {
    return this.expiresAt.getTime() <= Date.now();
  }

  public reset(): void {
    this.documentNumber = undefined;
    this.currentStep = 'IDLE';
    this.tempData = undefined;
    this.operatorId = undefined;
    this.expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    this.touch();
  }

  private touch(): void {
    this.updatedAt = new Date();
  }
}
