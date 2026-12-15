import { describe, expect, it } from 'bun:test';
import { InvalidPhoneException } from '../errors';
import { Phone } from './phone.vo';

describe('Phone.canonical', () => {
  it('removes non-digit characters', () => {
    expect(Phone.canonical('(11) 99888-7766')).toBe('11998887766');
  });

  it('strips brazilian country code from long numbers', () => {
    expect(Phone.canonical('5511998887766')).toBe('11998887766');
  });

  it('keeps national numbers untouched', () => {
    expect(Phone.canonical('11998887766')).toBe('11998887766');
  });

  it('strips leading zeros', () => {
    expect(Phone.canonical('011998887766')).toBe('11998887766');
  });

  it('returns empty string for input without digits', () => {
    expect(Phone.canonical('(xx)')).toBe('');
  });
});

describe('Phone.matches', () => {
  it('matches formatted national against international with DDI', () => {
    expect(Phone.matches('5511998887766', '(11) 99888-7766')).toBe(true);
  });

  it('matches when both sides use DDI with different masks', () => {
    expect(Phone.matches('+55 11 99888-7766', '5511998887766')).toBe(true);
  });

  it('matches landline with DDD against same number with DDI', () => {
    expect(Phone.matches('551133334444', '1133334444')).toBe(true);
  });

  it('matches stored number with leading zero against clean sender', () => {
    expect(Phone.matches('11998887766', '011998887766')).toBe(true);
  });

  it('does not match different numbers', () => {
    expect(Phone.matches('5511998887766', '5511777766554')).toBe(false);
  });

  it('does not match when one side is missing', () => {
    expect(Phone.matches('5511998887766', undefined)).toBe(false);
    expect(Phone.matches(null, '5511998887766')).toBe(false);
    expect(Phone.matches(undefined, null)).toBe(false);
  });

  it('does not match when one side is empty', () => {
    expect(Phone.matches('5511998887766', '')).toBe(false);
  });

  it('fails closed for short stored fragments', () => {
    expect(Phone.matches('5511998887766', '99887766')).toBe(false);
  });
});

describe('Phone.matches (instance)', () => {
  it('delegates to static matcher', () => {
    const a: Phone = Phone.create('5511998887766');
    const b: Phone = Phone.create('(11) 99888-7766');

    expect(a.matches(b)).toBe(true);
  });
});

describe('Phone.create', () => {
  it('rejects numbers with too few digits', () => {
    expect(() => Phone.create('1234')).toThrow(InvalidPhoneException);
  });

  it('rejects numbers with too many digits', () => {
    expect(() => Phone.create('55119988877669')).toThrow(InvalidPhoneException);
  });
});

describe('Phone.matches without the leading 9 (F11)', () => {
  it('matches a mobile with and without the 9', () => {
    expect(Phone.matches('551198887766', '5511998887766')).toBe(true);
    expect(Phone.matches('(11) 9888-7766', '11998887766')).toBe(true);
  });

  it('does not match a different DDD', () => {
    expect(Phone.matches('552198887766', '5511998887766')).toBe(false);
  });

  it('does not match a different number', () => {
    expect(Phone.matches('551198887765', '5511998887766')).toBe(false);
  });

  it('gives the same line key with and without the 9', () => {
    expect(Phone.lineKey('5511998887766')).toBe('1198887766');
    expect(Phone.lineKey('551198887766')).toBe('1198887766');
    expect(Phone.lineKey('123')).toBeNull();
  });
});
