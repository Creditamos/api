import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { registerEntity } from '../../../common/entity-registry';
import { Client } from '../../clients/entities/client.entity';
import { Supplier } from '../supplier.entity';

interface CompanySupplierProps {
  headquarters: Client;
  supplier: Supplier;
  marginRate?: string;
  maxTerm?: number;
}

@Entity({ tableName: 'company_suppliers' })
export class CompanySupplier {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => Client, { joinColumn: 'headquarters_id' })
  public headquarters!: Client;

  @ManyToOne(() => Supplier, { joinColumn: 'supplier_id' })
  public supplier!: Supplier;

  @Property({ type: 'boolean', default: true })
  public isActive: boolean = true;

  @Property({ type: 'decimal', precision: 10, scale: 4, default: '0' })
  public marginRate: string = '0.0000';

  @Property({ type: 'integer', nullable: true })
  public maxTerm?: number;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: CompanySupplierProps): CompanySupplier {
    const binding: CompanySupplier = new this();

    binding.headquarters = props.headquarters;
    binding.supplier = props.supplier;
    binding.marginRate = props.marginRate ?? '0.0000';
    binding.maxTerm = props.maxTerm;

    return binding;
  }
}

registerEntity('CompanySupplier', () => CompanySupplier);
