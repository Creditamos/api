import { describe, expect, it } from 'bun:test';
import { ALL_AREA_CODES, areaCodeOf, isAreaCode } from './area-codes';

describe('area codes', () => {
  it('lists the 67 Brazilian area codes', () => {
    expect(ALL_AREA_CODES).toHaveLength(67);
    expect(new Set(ALL_AREA_CODES).size).toBe(67);
  });

  it('accepts real area codes only', () => {
    expect(isAreaCode('11')).toBe(true);
    expect(isAreaCode('20')).toBe(false);
  });

  it('reads the area code from national and international numbers', () => {
    expect(areaCodeOf('5511912345678')).toBe('11');
    expect(areaCodeOf('+55 (21) 91234-5678')).toBe('21');
    expect(areaCodeOf('1932345678')).toBe('19');
    expect(areaCodeOf('011912345678')).toBe('11');
  });

  it('returns null for unknown or malformed numbers', () => {
    expect(areaCodeOf('2012345678')).toBeNull();
    expect(areaCodeOf('12345')).toBeNull();
    expect(areaCodeOf(null)).toBeNull();
  });
});
