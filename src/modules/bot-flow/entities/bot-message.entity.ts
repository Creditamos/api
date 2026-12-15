import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { registerEntity } from '../../../common/entity-registry';
import { PartnerTermAcceptance } from './partner-term-acceptance.entity';

export type BotMessageDirection = 'IN' | 'OUT';

interface BotMessageProps {
  phone: string;
  direction: BotMessageDirection;
  text: string;
  partnerTerm?: PartnerTermAcceptance;
  createdAt?: Date;
}

/**
 * F09: mensagem recebida (IN) ou enviada (OUT) pelo bot. As mensagens de uma
 * indicação ficam ligadas ao termo do parceiro daquela indicação, que depois
 * fica ligado à proposta: é a conversa guardada como prova (F10).
 */
@Entity({ tableName: 'bot_messages' })
export class BotMessage {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @Property({ type: 'string', length: 20 })
  public phone!: string;

  @Property({ type: 'string', length: 3 })
  public direction!: BotMessageDirection;

  @Property({ type: 'text' })
  public text!: string;

  @ManyToOne(() => PartnerTermAcceptance, {
    joinColumn: 'partner_term_id',
    nullable: true,
    deleteRule: 'set null',
  })
  public partnerTerm?: PartnerTermAcceptance;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: BotMessageProps): BotMessage {
    const message: BotMessage = new this();
    message.phone = props.phone;
    message.direction = props.direction;
    message.text = props.text;
    message.partnerTerm = props.partnerTerm;
    if (props.createdAt) message.createdAt = props.createdAt;
    return message;
  }
}

registerEntity('BotMessage', () => BotMessage);
