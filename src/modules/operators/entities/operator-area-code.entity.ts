import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { registerEntity } from '../../../common/entity-registry';
import { Operator } from './operator.entity';

/** F06: DDD que o operador atende. */
@Entity({ tableName: 'operator_area_codes' })
export class OperatorAreaCode {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => Operator, { joinColumn: 'operator_id', deleteRule: 'cascade' })
  public operator!: Operator;

  @Property({ type: 'string', length: 2 })
  public areaCode!: string;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(operator: Operator, areaCode: string): OperatorAreaCode {
    const link: OperatorAreaCode = new this();
    link.operator = operator;
    link.areaCode = areaCode;
    return link;
  }
}

registerEntity('OperatorAreaCode', () => OperatorAreaCode);
