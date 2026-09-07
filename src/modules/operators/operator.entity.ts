import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { Supplier } from '../suppliers/supplier.entity';

interface OperatorProps {
  supplier: Supplier;
  fullName: string;
  documentNumber: string;
  identityDocument?: string;
  birthDate?: Date;
  phone?: string;
  email?: string;
}

@Entity({ tableName: 'operators' })
export class Operator {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => Supplier, { joinColumn: 'supplier_id' })
  public supplier!: Supplier;

  @Property({ type: 'string', length: 255 })
  public fullName!: string;

  @Property({ type: 'string', length: 14, unique: true })
  public documentNumber!: string;

  @Property({ type: 'string', length: 20, nullable: true })
  public identityDocument?: string;

  @Property({ type: 'date', nullable: true })
  public birthDate?: Date;

  @Property({ type: 'string', length: 20, nullable: true })
  public phone?: string;

  @Property({ type: 'string', length: 255, nullable: true, unique: true })
  public email?: string;

  @Property({ type: 'boolean', default: true })
  public isActive: boolean = true;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: OperatorProps): Operator {
    const operator: Operator = new this();

    operator.supplier = props.supplier;
    operator.fullName = props.fullName;
    operator.documentNumber = props.documentNumber;
    operator.identityDocument = props.identityDocument;
    operator.birthDate = props.birthDate;
    operator.phone = props.phone;
    operator.email = props.email;

    return operator;
  }
}
