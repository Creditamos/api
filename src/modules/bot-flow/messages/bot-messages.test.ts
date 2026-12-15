import { describe, expect, it } from 'bun:test';
import { aceite_message } from './bot-messages';

describe('aceite_message (F25)', () => {
  it('names the client, the partner, the product and the value', () => {
    const text: string = aceite_message({
      clientName: 'Maria',
      partnerName: 'Leonardo',
      productName: 'CDC',
      value: 'R$ 100.000,00',
      url: 'https://creditamos.com.br/aceite/tok',
    });

    expect(text).toBe(
      'Olá, Maria! Leonardo, seu parceiro aqui da Creditamos, fez uma indicação para você ' +
        'obter um crédito de CDC no valor de R$ 100.000,00.\n\n' +
        'Para seguir, confira os dados e autorize a pesquisa no link abaixo:\n\n' +
        'https://creditamos.com.br/aceite/tok',
    );
  });

  it('falls back to a generic partner and no product', () => {
    const text: string = aceite_message({
      clientName: 'Maria',
      value: '500,00',
      url: 'https://creditamos.com.br/aceite/tok',
    });

    expect(text).toStartWith(
      'Olá, Maria! Um parceiro da Creditamos fez uma indicação para você obter um crédito no valor de R$ 500,00.',
    );
  });

  it('never mentions a bank or the old partner wording', () => {
    const text: string = aceite_message({
      clientName: 'Maria',
      partnerName: 'Leonardo',
      productName: 'CDC',
      value: 'R$ 1,00',
      url: 'u',
    });

    expect(text.toLowerCase()).not.toContain('banco');
    expect(text).not.toContain('360 Resolve');
  });
});
