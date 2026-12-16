import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';

export type InviteEventType = 'OPEN' | 'EXPIRED_OPEN' | 'SIGNUP';

/** Abertura da página do convite ou cadastro enviado por ele (métricas da F30). */
@Entity({ tableName: 'partner_invite_events' })
export class PartnerInviteEvent {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @Property({ type: 'uuid' })
  public linkId!: string;

  @Property({ type: 'string', length: 20 })
  public type!: InviteEventType;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  public static of(linkId: string, type: InviteEventType): PartnerInviteEvent {
    const event: PartnerInviteEvent = new PartnerInviteEvent();
    event.linkId = linkId;
    event.type = type;
    return event;
  }
}
