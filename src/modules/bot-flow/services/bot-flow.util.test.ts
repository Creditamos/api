import { describe, expect, it } from 'bun:test';
import {
  botLinesFor,
  isSkipPlate,
  isValidPersonName,
  parseAccount,
  parseAgency,
  parseAssetType,
  parseBankCode,
  parseBirthDate,
  parseMobilePhone,
  parseProductType,
  parseVehicleModel,
  parseVehicleYear,
  pickProductLine,
} from './bot-flow.util';

describe('parseProductType', () => {
  it('accepts digits 1 and 2 with or without leading zero', () => {
    expect(parseProductType('1')).toBe('FINANCIAMENTO');
    expect(parseProductType('01')).toBe('FINANCIAMENTO');
    expect(parseProductType('2')).toBe('REFINANCIAMENTO');
    expect(parseProductType('02')).toBe('REFINANCIAMENTO');
  });

  it('accepts natural language and combinations', () => {
    expect(parseProductType('financiamento')).toBe('FINANCIAMENTO');
    expect(parseProductType('Financiamento')).toBe('FINANCIAMENTO');
    expect(parseProductType('CDC Financiamento')).toBe('FINANCIAMENTO');
    expect(parseProductType('1 - CDC: Financiamento')).toBe('FINANCIAMENTO');
    expect(parseProductType('refinanciamento')).toBe('REFINANCIAMENTO');
    expect(parseProductType('Refinanciamento')).toBe('REFINANCIAMENTO');
    expect(parseProductType('CDC: Refinanciamento')).toBe('REFINANCIAMENTO');
    expect(parseProductType('2 - CDC: Refinanciamento')).toBe('REFINANCIAMENTO');
  });

  it('rejects invalid or unknown products', () => {
    expect(parseProductType('0')).toBeNull();
    expect(parseProductType('3')).toBeNull();
    expect(parseProductType('emprestimo')).toBeNull();
    expect(parseProductType('consorcio')).toBeNull();
    expect(parseProductType('')).toBeNull();
  });
});

describe('parseAssetType', () => {
  it('accepts the bare menu number with or without a leading zero', () => {
    expect(parseAssetType('1')).toBe('01');
    expect(parseAssetType('01')).toBe('01');
    expect(parseAssetType('5')).toBe('05');
    expect(parseAssetType('05')).toBe('05');
  });

  it('accepts the asset label in natural language', () => {
    expect(parseAssetType('Caminhão')).toBe('01');
    expect(parseAssetType('carro')).toBe('02');
    expect(parseAssetType('Moto')).toBe('03');
    expect(parseAssetType('implemento')).toBe('04');
    expect(parseAssetType('Outro')).toBe('05');
  });

  it('ignores accents, casing and surrounding whitespace', () => {
    expect(parseAssetType('  CAMINHAO  ')).toBe('01');
    expect(parseAssetType('caminhão')).toBe('01');
    expect(parseAssetType('Automóvel')).toBe('02');
    expect(parseAssetType('automovel')).toBe('02');
  });

  it('tolerates collapsed internal whitespace', () => {
    expect(parseAssetType('caminhao   pesado')).toBeNull();
    expect(parseAssetType('  03  ')).toBe('03');
  });

  it('accepts common synonyms for the label', () => {
    expect(parseAssetType('motocicleta')).toBe('03');
    expect(parseAssetType('outra')).toBe('05');
  });

  it('rejects anything outside the five known assets', () => {
    expect(parseAssetType('6')).toBeNull();
    expect(parseAssetType('0')).toBeNull();
    expect(parseAssetType('00')).toBeNull();
    expect(parseAssetType('caminhão pesado')).toBeNull();
    expect(parseAssetType('borracha')).toBeNull();
    expect(parseAssetType('')).toBeNull();
  });
});

describe('pickProductLine (F23)', () => {
  it('takes the option number', () => {
    expect(pickProductLine('2', ['FINANCIAMENTO', 'REFINANCIAMENTO'])).toBe('REFINANCIAMENTO');
    expect(pickProductLine('1', ['REFINANCIAMENTO'])).toBe('REFINANCIAMENTO');
  });

  it('refuses numbers outside the menu', () => {
    expect(pickProductLine('3', ['FINANCIAMENTO', 'REFINANCIAMENTO'])).toBeNull();
    expect(pickProductLine('0', ['FINANCIAMENTO'])).toBeNull();
  });

  it('accepts the name only for an enabled line', () => {
    expect(pickProductLine('Refinanciamento', ['REFINANCIAMENTO'])).toBe('REFINANCIAMENTO');
    expect(pickProductLine('refinanciamento', ['FINANCIAMENTO'])).toBeNull();
  });

  it('keeps the bot order and drops lines it cannot handle', () => {
    expect(botLinesFor(['1.7', '1.3', '1.1']).map((line) => line.code)).toEqual(['1.1', '1.7']);
  });
});

describe('parseBirthDate (F12)', () => {
  const today = new Date(Date.UTC(2026, 11, 15));

  it('accepts dd/mm/aaaa, other separators and only digits', () => {
    expect(parseBirthDate('05/03/1980', today)).toEqual({ ok: true, value: '1980-03-05' });
    expect(parseBirthDate('5-3-1980', today)).toEqual({ ok: true, value: '1980-03-05' });
    expect(parseBirthDate('05.03.1980', today)).toEqual({ ok: true, value: '1980-03-05' });
    expect(parseBirthDate('05031980', today)).toEqual({ ok: true, value: '1980-03-05' });
  });

  it('refuses dates that do not exist', () => {
    expect(parseBirthDate('31/02/1980', today)).toEqual({ ok: false, reason: 'invalid' });
    expect(parseBirthDate('29/02/1981', today)).toEqual({ ok: false, reason: 'invalid' });
    expect(parseBirthDate('ontem', today)).toEqual({ ok: false, reason: 'invalid' });
    expect(parseBirthDate('01/01/1800', today)).toEqual({ ok: false, reason: 'invalid' });
    expect(parseBirthDate('01/01/2030', today)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('refuses anyone under 18, counting the birthday', () => {
    expect(parseBirthDate('15/12/2008', today)).toEqual({ ok: true, value: '2008-12-15' });
    expect(parseBirthDate('16/12/2008', today)).toEqual({ ok: false, reason: 'underage' });
  });
});

describe('F13: bank account parsing', () => {
  it('pads the bank code to 3 digits and refuses anything else', () => {
    expect(parseBankCode('341')).toBe('341');
    expect(parseBankCode(' 1 ')).toBe('001');
    expect(parseBankCode('33')).toBe('033');
    expect(parseBankCode('000')).toBeNull();
    expect(parseBankCode('Itaú')).toBeNull();
    expect(parseBankCode('3410')).toBeNull();
  });

  it('accepts the agency with or without its digit', () => {
    expect(parseAgency('1234')).toBe('1234');
    expect(parseAgency('1234-x')).toBe('1234-X');
    expect(parseAgency('0001')).toBe('0001');
    expect(parseAgency('0000')).toBeNull();
    expect(parseAgency('123456')).toBeNull();
    expect(parseAgency('ag 12')).toBeNull();
  });

  it('splits the account and its digit', () => {
    expect(parseAccount('12345-6')).toEqual({ account: '12345', digit: '6' });
    expect(parseAccount('1234 56')).toEqual({ account: '12345', digit: '6' });
    expect(parseAccount('98.765-x')).toEqual({ account: '98765', digit: 'X' });
    expect(parseAccount('7')).toBeNull();
    expect(parseAccount('00000-0')).toBeNull();
    expect(parseAccount('conta 123')).toBeNull();
  });
});

describe('F14: refinancing answers', () => {
  it('accepts years from 1950 to next year', () => {
    const now = new Date('2026-12-16T12:00:00Z');
    expect(parseVehicleYear('2019', now)).toBe(2019);
    expect(parseVehicleYear('1950', now)).toBe(1950);
    expect(parseVehicleYear('2027', now)).toBe(2027);
    expect(parseVehicleYear('2028', now)).toBeNull();
    expect(parseVehicleYear('1949', now)).toBeNull();
    expect(parseVehicleYear('19', now)).toBeNull();
  });

  it('keeps the brand and model as typed, trimmed', () => {
    expect(parseVehicleModel('  Fiat   Strada Freedom ')).toBe('Fiat Strada Freedom');
    expect(parseVehicleModel('1')).toBeNull();
    expect(parseVehicleModel('2020')).toBeNull();
  });
});

describe('parseMobilePhone (F42)', () => {
  it('aceita celular com DDD, com ou sem 55 e máscara', () => {
    expect(parseMobilePhone('11987654321')).toBe('11987654321');
    expect(parseMobilePhone('(11) 98765-4321')).toBe('11987654321');
    expect(parseMobilePhone('+55 11 98765-4321')).toBe('11987654321');
    expect(parseMobilePhone('5511987654321')).toBe('11987654321');
  });

  it('recusa letra, número curto, fixo e DDD inválido', () => {
    expect(parseMobilePhone('1198q670324')).toBeNull();
    expect(parseMobilePhone('123')).toBeNull();
    expect(parseMobilePhone('1198765432')).toBeNull();
    expect(parseMobilePhone('1133334444')).toBeNull();
    expect(parseMobilePhone('01987654321')).toBeNull();
    expect(parseMobilePhone('11887654321')).toBeNull();
  });
});

describe('isValidPersonName (F43)', () => {
  it('pede pelo menos 3 letras e nenhum número', () => {
    expect(isValidPersonName('Bianca Moura Tavares')).toBe(true);
    expect(isValidPersonName('Ana Lu')).toBe(true);
    expect(isValidPersonName('João da Silva')).toBe(true);
    expect(isValidPersonName('Ana')).toBe(false);
    expect(isValidPersonName('olá')).toBe(false);
    expect(isValidPersonName('-')).toBe(false);
    expect(isValidPersonName('Oi')).toBe(false);
    expect(isValidPersonName('Bianca 2')).toBe(false);
  });
});

describe('isSkipPlate (F50)', () => {
  it('keeps 0 and SEM PLACA as "no plate"', () => {
    expect(isSkipPlate('0')).toBe(true);
    expect(isSkipPlate('SEM PLACA')).toBe(true);
  });

  it('does not take X as "no plate", because X cancels the indication', () => {
    expect(isSkipPlate('x')).toBe(false);
    expect(isSkipPlate('X')).toBe(false);
  });
});
