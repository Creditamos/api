import { describe, expect, it } from 'bun:test';
import { parseActiveFilter } from './active-filter.util';

describe('P49 — filtro ?active= das listas', () => {
  it('all traz todos; false, inativos; o resto, ativos', () => {
    expect(parseActiveFilter('all')).toBeNull();
    expect(parseActiveFilter('false')).toBe(false);
    expect(parseActiveFilter('true')).toBe(true);
    expect(parseActiveFilter(undefined)).toBe(true);
  });
});
