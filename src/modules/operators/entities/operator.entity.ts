import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { Supplier } from '../../suppliers/supplier.entity';

interface OperatorProps {
  supplier: Supplier;
  code: string;
  fullName: string;
  cpf: string;
  rg?: string;
  birthDate?: Date;
  phone?: string;
  email?: string;
  region?: string;
}

@Entity({ tableName: 'operators' })
export class Operator {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => Supplier, { joinColumn: 'supplier_id' })
  public supplier!: Supplier;

  /** Número/código de negócio do operador — não é a PK. */
  @Property({ type: 'string', length: 20, unique: true })
  public code!: string;

  @Property({ type: 'string', length: 255 })
  public fullName!: string;

  @Property({ type: 'string', length: 11, unique: true })
  public cpf!: string;

  @Property({ type: 'string', length: 20, nullable: true })
  public rg?: string;

  @Property({ type: 'date', nullable: true })
  public birthDate?: Date;

  @Property({ type: 'string', length: 20, nullable: true })
  public phone?: string;

  @Property({ type: 'string', length: 255, nullable: true, unique: true })
  public email?: string;

  @Property({ type: 'string', length: 80, nullable: true })
  public region?: string;

  @Property({ type: 'boolean', default: true })
  public isActive: boolean = true;

  /** D01: recebe as propostas dos DDDs que nenhum operador do banco atende. */
  @Property({ type: 'boolean', default: false })
  public isDefault: boolean = false;

  /** F07 (D02): última vez que recebeu uma proposta, para o rodízio no empate. */
  @Property({ type: 'timestamptz', nullable: true })
  public lastAssignedAt?: Date;

  /** F21: assinatura do termo do operador (storage privado), reaproveitada nas próximas propostas. */
  @Property({ type: 'string', length: 255, nullable: true, hidden: true })
  public signatureKey?: string;

  @Property({ type: 'timestamptz', nullable: true })
  public signatureUpdatedAt?: Date;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: OperatorProps): Operator {
    const operator: Operator = new this();

    operator.supplier = props.supplier;
    operator.code = props.code;
    operator.fullName = props.fullName;
    operator.cpf = props.cpf;
    operator.rg = props.rg;
    operator.birthDate = props.birthDate;
    operator.phone = props.phone;
    operator.email = props.email;
    operator.region = props.region;

    return operator;
  }
}
