import { type CustomDecorator, SetMetadata } from '@nestjs/common';
import { ADMIN_AUTH_KEY } from '../metadata/admin-auth.metadata';

/**
 * Marca o endpoint como exclusivo de administradores autenticados
 * (sessão via cookie `creditamos_session`). A API key sozinha não é
 * suficiente — o SessionGuard exige uma sessão válida.
 */
export function AdminAuth(): CustomDecorator<string> {
  return SetMetadata(ADMIN_AUTH_KEY, true);
}
