import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { Money } from '../../../value-objects/money.vo';
import { Client } from '../../clients/entities/client.entity';
import { Operator } from '../../operators/entities/operator.entity';
import { Product } from '../../products/entities/product.entity';

interface CreditProposalProps {
  client: Client;
  product: Product;
  requestedAmount: Money;
  preApprovedLimit?: Money;
  status?: string;
  operator?: Operator;
  externalKey?: string;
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

  @Property({ type: 'decimal', precision: 15, scale: 2, nullable: true })
  public preApprovedLimit?: string;

  @Property({ type: 'string', length: 50, default: 'PENDING' })
  public status: string = 'PENDING';

  @Property({ type: 'string', length: 64, nullable: true, unique: true })
  public externalKey?: string;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public updatedAt: Date = new Date();

  private constructor() {}

  public static create(props: CreditProposalProps): CreditProposal {
    const proposal: CreditProposal = new this();

    proposal.client = props.client;
    proposal.product = props.product;
    proposal.requestedAmount = props.requestedAmount.toString();
    proposal.preApprovedLimit = props.preApprovedLimit?.toString();
    proposal.status = props.status ?? 'PENDING';
    proposal.operator = props.operator;
    proposal.externalKey = props.externalKey;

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
