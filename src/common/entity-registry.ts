import type { EntityName } from '@mikro-orm/core';

const entities: Map<string, () => unknown> = new Map();

export function registerEntity<T>(name: string, getter: () => T): void {
  entities.set(name, getter);
}

export function entityRef<T>(name: string): EntityName<T> {
  const getter: (() => unknown) | undefined = entities.get(name);

  if (!getter) {
    throw new Error(`Entity ${name} is not registered`);
  }

  return getter() as EntityName<T>;
}
