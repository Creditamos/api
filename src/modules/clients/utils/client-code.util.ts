import type { EntityManager } from '@mikro-orm/postgresql';

/**
 * Retorna o próximo número de cadastro de cliente.
 *
 * `clients.code` é único; o valor é derivado do maior código existente + 1.
 * A unicidade é reforçada pela constraint `uq_clients_code`.
 */
export async function nextClientCode(em: EntityManager): Promise<string> {
  const rows = await em
    .getConnection()
    .execute<Array<{ max: string | null }>>('SELECT MAX(code) AS max FROM clients', [], 'all');

  const max: number = rows[0]?.max ? Number.parseInt(rows[0].max, 10) : 0;
  return String(max + 1);
}
