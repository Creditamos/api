import { Entity, PrimaryKey, Property, ManyToOne } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { Client } from './client.entity';
import { Product } from './product.entity';
import { Operator } from './operator.entity';
import { Money } from '../value-objects/money.vo';

interface CreditProposalProps {
  client: Client;
  product: Product;
  requestedAmount: Money;
  status?: string;
  operator?: Operator;
}

@Entity({ tableName: 'credit_proposals' })
export class CreditProposal {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => Client, { joinColumn: 'client_id' })
  public client!: Client;

  @ManyToOne(() => Product, { joinColumn: 'product_id' })
  public product!: Product;

  @ManyToOne(() => Operator, { joinColumn: 'operator_id', nullable: true })
  public operator?: Operator;

  @Property({ type: 'decimal', precision: 15, scale: 2 })
  public requestedAmount!: string;

  @Property({ length: 50, default: 'PENDING' })
  public status: string = 'PENDING';

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public updatedAt: Date = new Date();

  private constructor() { }

  public static create(props: CreditProposalProps): CreditProposal {
    const proposal: CreditProposal = new this();

    proposal.client = props.client;
    proposal.product = props.product;
    proposal.requestedAmount = props.requestedAmount.toString();
    proposal.status = props.status ?? 'PENDING';
    proposal.operator = props.operator;

    return proposal;
  }

  public getRequestedAmount(): Money {
    return Money.create(this.requestedAmount);
  }

  public setRequestedAmount(amount: Money): void {
    this.requestedAmount = amount.toString();
    this.updatedAt = new Date();
  }
}
