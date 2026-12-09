import { describe, expect, it } from 'bun:test';
import { maskAcceptanceDocument, maskAcceptanceEmail } from './acceptance.service';

describe('acceptance summary masks', () => {
  it('hides the first and last CPF digits', () => {
    expect(maskAcceptanceDocument('12345678909')).toBe('***.456.789-**');
    expect(maskAcceptanceDocument('123.456.789-09')).toBe('***.456.789-**');
  });

  it('shows the whole CNPJ, which is public', () => {
    expect(maskAcceptanceDocument('47370686000176')).toBe('47.370.686/0001-76');
  });

  it('never echoes an unexpected document', () => {
    expect(maskAcceptanceDocument('123')).toBe('***');
  });

  it('keeps only the start of the e-mail user', () => {
    expect(maskAcceptanceEmail('joaosilva@exemplo.com')).toBe('jo***@exemplo.com');
    expect(maskAcceptanceEmail('ab@x.com')).toBe('a***@x.com');
    expect(maskAcceptanceEmail('a@x.com')).toBe('a***@x.com');
  });

  it('returns null without a valid e-mail', () => {
    expect(maskAcceptanceEmail(null)).toBeNull();
    expect(maskAcceptanceEmail('')).toBeNull();
    expect(maskAcceptanceEmail('@x.com')).toBeNull();
  });
});
