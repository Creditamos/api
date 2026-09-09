import { Entity, ManyToOne, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { registerEntity } from '../../../common/entity-registry';
import { ClientClass, type ClientPersonType } from './client-class.entity';

interface ClientSubclassProps {
  class: ClientClass;
  code: string;
  name: string;
  allowedPersonTypes?: ClientPersonType[];
}

@Entity({ tableName: 'client_subclasses' })
export class ClientSubclass {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @ManyToOne(() => ClientClass, { joinColumn: 'class_id' })
  public class!: ClientClass;

  /** Código de negócio da Subclasse (ex.: "1.1", "1.11") — não é a PK. */
  @Property({ type: 'string', length: 20, unique: true })
  public code!: string;

  @Property({ type: 'string', length: 100 })
  public name!: string;

  /** Tipos de pessoa (PJ/PF) permitidos para Clientes desta Subclasse. */
  @Property({ type: 'array' })
  public allowedPersonTypes: ClientPersonType[] = ['INDIVIDUAL', 'CORPORATE'];

  @Property({ type: 'boolean', default: true })
  public isActive: boolean = true;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: ClientSubclassProps): ClientSubclass {
    const clientSubclass: ClientSubclass = new this();

    clientSubclass.class = props.class;
    clientSubclass.code = props.code;
    clientSubclass.name = props.name;
    clientSubclass.allowedPersonTypes = props.allowedPersonTypes ?? ['INDIVIDUAL', 'CORPORATE'];

    return clientSubclass;
  }

  public allows(personType: ClientPersonType): boolean {
    return this.allowedPersonTypes.includes(personType);
  }
}

registerEntity('ClientSubclass', () => ClientSubclass);
