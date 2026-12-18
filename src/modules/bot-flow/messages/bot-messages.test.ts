import { describe, expect, it } from 'bun:test';
import {
  aceite_message,
  invalid_client_document_message,
  operator_term_link_message,
} from './bot-messages';

describe('aceite_message (F25)', () => {
  it('PJ: talks to the partner of the company and names the company', () => {
    const text: string = aceite_message({
      clientName: 'João Sócio da Silva',
      partnerName: 'Rodrigo',
      productName: 'Refinanciamento de veículo',
      companyName: 'FROTA DELTA TRANSPORTES LTDA',
      value: 'R$ 370.000,00',
      url: 'u',
    });
    expect(text).toStartWith(
      'Olá, João Sócio da Silva! Rodrigo, seu parceiro aqui da Creditamos, fez uma indicação de ' +
        'Refinanciamento de veículo para a empresa FROTA DELTA TRANSPORTES LTDA, no valor de R$ 370.000,00.',
    );
  });

  it('names the client, the partner, the product and the value', () => {
    const text: string = aceite_message({
      clientName: 'Maria',
      partnerName: 'Leonardo',
      productName: 'CDC',
      value: 'R$ 100.000,00',
      url: 'https://creditamos.com.br/aceite/tok',
    });

    expect(text).toBe(
      'Olá, Maria! Leonardo, seu parceiro aqui da Creditamos, fez uma indicação de CDC ' +
        'para você, no valor de R$ 100.000,00.\n\n' +
        'Para seguir, confira os dados e autorize a pesquisa no link abaixo:\n\n' +
        'https://creditamos.com.br/aceite/tok',
    );
  });

  it('without a partner (panel proposal) speaks for Creditamos, not a partner', () => {
    const text: string = aceite_message({
      clientName: 'Maria',
      value: '500,00',
      url: 'https://creditamos.com.br/aceite/tok',
    });

    expect(text).toStartWith(
      'Olá, Maria! A Creditamos registrou uma solicitação para você, no valor de R$ 500,00.',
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

describe('operator_term_link_message (F21)', () => {
  it('tells the operator the code, product and value, with no client data', () => {
    const text: string = operator_term_link_message({
      operatorName: 'Carla Mendes',
      value: 'R$ 150.000,00',
      code: 19,
      productName: 'CDC',
      url: 'https://creditamos.com.br/aceite-operador/abc',
    });

    expect(text).toBe(
      'Olá, Carla! Nova proposta #0019 (CDC, R$ 150.000,00).\n\n' +
        'Para ver os dados do cliente, confirme o termo de confidencialidade:\n\n' +
        'https://creditamos.com.br/aceite-operador/abc',
    );
    expect(text).not.toContain('pré-aprovada');
  });
});

describe('invalid_client_document_message (D20)', () => {
  it('diz o que está errado no CNPJ e pede de novo, sem falar em recomeçar', () => {
    // O CNPJ do teste de 17/12, com um dígito trocado (7 no lugar do 8).
    expect(invalid_client_document_message('cnpj', '54779715000140')).toBe(
      'Esse CNPJ não existe: algum número foi digitado errado. Confira e digite de novo.',
    );
    expect(invalid_client_document_message('cnpj', '5477981500014')).toBe(
      'O CNPJ tem 14 números, e você digitou 13. Confira e digite de novo.',
    );
    expect(invalid_client_document_message('cnpj', '265.306.228-37')).toContain(
      'Isso parece um CPF',
    );
    expect(invalid_client_document_message('cnpj', 'abc')).toContain('só tem números');
    for (const text of ['54779715000140', '123', 'abc']) {
      expect(invalid_client_document_message('cnpj', text)).not.toContain('"0"');
    }
  });

  it('faz o mesmo com o CPF', () => {
    expect(invalid_client_document_message('cpf', '123.456.789-00')).toContain(
      'Esse CPF não existe',
    );
    expect(invalid_client_document_message('cpf', '54779815000140')).toContain(
      'Isso parece um CNPJ',
    );
    expect(invalid_client_document_message('cpf', '1234')).toBe(
      'O CPF tem 11 números, e você digitou 4. Confira e digite de novo.',
    );
  });
});
