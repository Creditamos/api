import { describe, expect, it } from 'bun:test';
import { parseAssetType } from './bot-flow.util';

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
