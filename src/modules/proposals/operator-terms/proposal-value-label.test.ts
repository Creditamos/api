import { describe, expect, it } from 'bun:test';
import type { CreditProposal } from '../entities/credit-proposal.entity';
import { proposalValueLabel } from './operator-terms';

describe('proposalValueLabel (F44)', () => {
  it('mostra o valor pedido no crédito', () => {
    const proposal = { requestedAmount: '50000.00' } as unknown as CreditProposal;
    expect(proposalValueLabel(proposal)).toBe('R$ 50.000,00');
  });

  it('mostra as vidas no Seguro Saúde, nunca R$ 0,00', () => {
    const three = {
      requestedAmount: '0',
      healthQuote: { livesCount: 3 },
    } as unknown as CreditProposal;
    const one = {
      requestedAmount: '0',
      healthQuote: { livesCount: 1 },
    } as unknown as CreditProposal;
    expect(proposalValueLabel(three)).toBe('3 vidas');
    expect(proposalValueLabel(one)).toBe('1 vida');
  });
});
