import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';

export type BotStep =
  | 'IDLE'
  | 'WAITING_DOCUMENT'
  | 'PARTNER_CHOOSING_ACTION'
  | 'AWAITING_INDICATION_CPF'
  | 'AWAITING_INDICATION_NAME'
  | 'AWAITING_INDICATION_PHONE'
  | 'NEW_USER_CHOOSING_OPTION'
  | 'CLIENT_REGISTERING_NAME'
  | 'CLIENT_REGISTERING_PHONE'
  | 'CLIENT_REGISTERING_EMAIL'
  | 'CLIENT_REGISTERING_COMPANY'
  | 'WAITING_AMOUNT';

interface BotSessionProps {
  phone: string;
  documentNumber?: string;
  currentStep?: BotStep;
  tempData?: Record<string, unknown>;
  expiresAt?: Date;
}

@Entity({ tableName: 'bot_sessions' })
export class BotSession {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @Property({ type: 'string', length: 20, unique: true })
  public phone!: string;

  @Property({ type: 'string', length: 18, nullable: true })
  public documentNumber?: string;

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
    session.expiresAt = props.expiresAt ?? new Date(Date.now() + 10 * 60 * 1000);

    return session;
  }

  public setDocumentNumber(documentNumber: string): void {
    this.documentNumber = documentNumber;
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
    this.expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    this.touch();
  }

  private touch(): void {
    this.updatedAt = new Date();
  }
}
