import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { randomUUIDv7 } from 'bun';
import { registerEntity } from '../../../common/entity-registry';

interface ScopeProps {
  name: string;
  description?: string;
}

/**
 * Scope de autorização, no formato `<recurso>:<ação>` (ex.: `clients:read`).
 * Scopes são atribuídos a roles via `role_scopes`; a verificação de
 * autorização por endpoint usa o decorator `@Scope(...)`.
 */
@Entity({ tableName: 'scopes' })
export class Scope {
  @PrimaryKey({ type: 'uuid' })
  public id: string = randomUUIDv7();

  @Property({ type: 'string', length: 50, unique: true })
  public name!: string;

  @Property({ type: 'string', length: 255, nullable: true })
  public description?: string;

  @Property({ type: 'timestamptz', defaultRaw: 'CURRENT_TIMESTAMP' })
  public createdAt: Date = new Date();

  private constructor() {}

  public static create(props: ScopeProps): Scope {
    const scope: Scope = new this();

    scope.name = props.name;
    scope.description = props.description;

    return scope;
  }
}

registerEntity('Scope', () => Scope);
