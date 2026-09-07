import { describe, expect, it } from 'bun:test';
import { constantTimeEquals } from './constant-time.util';

describe('constantTimeEquals', () => {
  it('returns true for equal values', () => {
    expect(constantTimeEquals('secret-value', 'secret-value')).toBe(true);
  });

  it('returns false for different values', () => {
    expect(constantTimeEquals('secret-value', 'another-value')).toBe(false);
  });

  it('returns false for values with different lengths', () => {
    expect(constantTimeEquals('short', 'a-much-longer-secret')).toBe(false);
  });

  it('returns false when the provided value is undefined', () => {
    expect(constantTimeEquals(undefined, 'secret-value')).toBe(false);
  });

  it('returns false when the expected value is undefined', () => {
    expect(constantTimeEquals('secret-value', undefined)).toBe(false);
  });

  it('returns false when both values are undefined', () => {
    expect(constantTimeEquals(undefined, undefined)).toBe(false);
  });

  it('handles long values without throwing', () => {
    const longA = 'a'.repeat(10_000);
    const longB = 'b'.repeat(10_000);
    expect(constantTimeEquals(longA, longA)).toBe(true);
    expect(constantTimeEquals(longA, longB)).toBe(false);
  });
});
