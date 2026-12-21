import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { Client } from './client.entity';

interface IndicationReleaseProps {
  client: Client;
  partner: Client;
  transferred: boolean;
  previousAgent?: Client;
  releasedBy?: string;
}

/**
 * F55: o gestor libera um parceiro para indicar um cliente que já tem cadastro.
 * Vale para uma indicação; depois de usada, é preciso liberar de novo.
 */
@Entity({ tableName: 'indication_releases' })
export class IndicationRelease {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => Client, { joinColumn: 'client_id' })
  public client!: Client;

  @ManyToOne(() => Client, { joinColumn: 'partner_id' })
  public partner!: Client;

  /** O cliente passou para a rede do parceiro nesta liberação. */
  @Property({ type: 'boolean', default: false })
  public transferred: boolean = false;

  /** De quem era o cliente antes da transferência. */
  @ManyToOne(() => Client, { joinColumn: 'previous_agent_id', nullable: true })
  public previousAgent?: Client;

  /** Usuário do painel que liberou. */
  @Property({ type: 'uuid', nullable: true })
  public releasedBy?: string;

  @Property({ type: 'uuid', nullable: true })
  public proposalId?: string;

  @Property({ type: 'timestamptz', nullable: true })
  public usedAt?: Date;

  @Property({ type: 'timestamptz', nullable: true })
  public cancelledAt?: Date;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: IndicationReleaseProps): IndicationRelease {
    const release: IndicationRelease = new this();
    release.client = props.client;
    release.partner = props.partner;
    release.transferred = props.transferred;
    release.previousAgent = props.previousAgent;
    release.releasedBy = props.releasedBy;
    return release;
  }
}
