import { type CustomDecorator, SetMetadata } from '@nestjs/common';
import type { AdminRole } from '../../modules/auth/admin-user.entity';
import { ROLES_KEY } from '../metadata/roles.metadata';

/**
 * Restringe o endpoint a administradores com uma das roles informadas.
 * Implica em autenticação por sessão (equivalente a @AdminAuth()).
 *
 * A infraestrutura existe desde o início para que autorização por role possa
 * evoluir sem reestruturar a autenticação.
 */
export function Roles(...roles: AdminRole[]): CustomDecorator<string> {
  return SetMetadata(ROLES_KEY, roles);
}
