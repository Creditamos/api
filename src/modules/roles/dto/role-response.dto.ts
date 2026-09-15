import type { Role } from '../../auth/entities/role.entity';
import type { Scope } from '../../auth/entities/scope.entity';

export interface ScopeResponse {
  id: string;
  name: string;
  description: string | null;
}

export interface RoleResponse {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  scopes: ScopeResponse[];
  userCount: number;
  createdAt: string;
  updatedAt: string;
}

export function toScopeResponse(scope: Scope): ScopeResponse {
  return {
    id: scope.id,
    name: scope.name,
    description: scope.description ?? null,
  };
}

export function toRoleResponse(
  role: Role,
  scopes: Scope[],
  userCount: number,
): RoleResponse {
  return {
    id: role.id,
    name: role.name,
    description: role.description ?? null,
    isActive: role.isActive,
    scopes: scopes.map(toScopeResponse),
    userCount,
    createdAt: role.createdAt.toISOString(),
    updatedAt: role.updatedAt.toISOString(),
  };
}