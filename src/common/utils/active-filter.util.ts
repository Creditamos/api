/**
 * Filtro `?active=` das listas: `all` → todos (`null`), `false` → inativos,
 * qualquer outro valor (ou ausente) → ativos.
 */
export function parseActiveFilter(value: string | undefined): boolean | null {
  if (value === 'all') return null;
  return value !== 'false';
}
