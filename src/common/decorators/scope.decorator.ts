import { type CustomDecorator, SetMetadata } from '@nestjs/common';
import { SCOPES_KEY } from '../metadata/scopes.metadata';

export type ScopeName = string;

/**
 * Restringe o endpoint a usuários autenticados que possuam pelo menos um dos
 * scopes informados (ex.: `@Scope("clients:read")`). Implica em autenticação
 * por sessão (equivalente a @AdminAuth()).
 *
 * A autorização é baseada nos scopes agregados pelas roles do usuário
 * (via `user_roles` → `role_scopes` → `scopes`), nunca em uma coluna `role`
 * única.
 */
export function Scope(...scopes: ScopeName[]): CustomDecorator<string> {
  return SetMetadata(SCOPES_KEY, scopes);
}
