import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';

export type ConsultationOutcome =
  | 'GRANTED'
  | 'DENIED'
  | 'NOT_FOUND'
  | 'INVALID'
  | 'REST_LOOKUP'
  /** F54: o parceiro tentou indicar um CPF ou CNPJ já cadastrado. */
  | 'DUPLICATE';

interface ConsultationLogProps {
  phone?: string;
  documentNumber?: string;
  outcome: ConsultationOutcome;
}

@Entity({ tableName: 'consultation_logs' })
export class ConsultationLog {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @Property({ type: 'string', length: 20, nullable: true })
  public phone?: string;

  @Property({ type: 'string', length: 18, nullable: true })
  public documentNumber?: string;

  @Property({ type: 'string', length: 12 })
  public outcome!: ConsultationOutcome;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: ConsultationLogProps): ConsultationLog {
    const log: ConsultationLog = new this();

    log.phone = props.phone;
    log.documentNumber = props.documentNumber;
    log.outcome = props.outcome;

    return log;
  }
}
