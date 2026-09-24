import { createHash } from 'node:crypto';

const NAMESPACE: string = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';

/**
 * Gera um UUID v5 (determinístico) a partir de um namespace fixo e um nome.
 * Mesmo nome sempre produz o mesmo UUID — estável entre execuções de seeders.
 */
export function deterministicUuid(name: string): string {
  const hash: Buffer<ArrayBuffer> = createHash('sha256').update(`${NAMESPACE}:${name}`).digest();

  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;

  const hex = hash.subarray(0, 16).toString('hex');

  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}
