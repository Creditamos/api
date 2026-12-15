import { describe, expect, it } from 'bun:test';
import type { CreditProposal } from '../entities/credit-proposal.entity';
import {
  buildAcceptanceSummary,
  maskAcceptanceDocument,
  maskAcceptanceEmail,
} from './acceptance.service';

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

describe('acceptance summary', () => {
  it('shows the product but never the bank (F01)', () => {
    const proposal = {
      acceptanceToken: 'tok',
      status: 'AWAITING_ACCEPTANCE',
      client: { name: 'Maria', personType: 'INDIVIDUAL', documentNumber: '12345678909' },
      product: { name: 'CDC', supplier: { name: 'Itaú' } },
      supplier: { name: 'Itaú' },
      getRequestedAmount: () => ({ toString: () => '100000' }),
      getDownPayment: () => undefined,
    } as unknown as CreditProposal;

    const summary = buildAcceptanceSummary(proposal);

    expect(summary.productName).toBe('CDC');
    expect('supplierName' in summary).toBe(false);
    expect(JSON.stringify(summary)).not.toContain('Itaú');
  });
});
