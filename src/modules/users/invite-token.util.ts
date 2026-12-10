import { createHash, randomBytes } from 'node:crypto';

/** Token do convite (P29): 32 bytes aleatórios, só o hash vai para o banco. */
export function createInviteToken(): { token: string; hash: string } {
  const token: string = randomBytes(32).toString('base64url');
  return { token, hash: hashInviteToken(token) };
}

export function hashInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function inviteTtlMs(): number {
  const hours: number = Number(process.env.INVITE_TTL_HOURS || 168);
  return (Number.isFinite(hours) && hours > 0 ? hours : 168) * 60 * 60 * 1000;
}
