import { createHash } from 'node:crypto';

/**
 * Gera o token opaco de sessão (256 bits, base64url). O valor bruto existe
 * apenas no cookie do administrador — nunca é persistido.
 */
export function generateSessionToken(): string {
  const bytes: Uint8Array<ArrayBufferLike> = new Uint8Array(32);
  crypto.getRandomValues(bytes);

  return Buffer.from(bytes).toString('base64url');
}

/**
 * Hash armazenado em `admin_sessions.token_hash` (SHA-256, hex).
 */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
