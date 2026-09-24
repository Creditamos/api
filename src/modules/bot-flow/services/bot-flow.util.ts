import { Money } from '../../../value-objects/money.vo';
import type { ClientPersonType } from '../../clients/entities/client-class.entity';

const INDIVIDUAL_TOKENS: ReadonlySet<string> = new Set([
  '01',
  '1',
  'pf',
  'pessoa física',
  'pessoa fisica',
  'física',
  'fisica',
  'pessoa fisica',
  'individual',
]);

const CORPORATE_TOKENS: ReadonlySet<string> = new Set([
  '02',
  '2',
  'pj',
  'juridica',
  'jurídica',
  'pessoa jurídica',
  'pessoa juridica',
  'persona juridica',
  'empresa',
  'corporativa',
  'corporate',
]);

const SKIP_PLATE_TOKENS: ReadonlySet<string> = new Set([
  '0',
  'nao',
  'não',
  'na',
  'n/a',
  'x',
  '-',
  'sem',
  'nenhuma',
]);

export function parsePersonType(input: string): ClientPersonType | null {
  const normalized: string = input.trim().toLowerCase().replace(/\s+/g, ' ');

  if (INDIVIDUAL_TOKENS.has(normalized)) {
    return 'INDIVIDUAL';
  }

  if (CORPORATE_TOKENS.has(normalized)) {
    return 'CORPORATE';
  }

  return null;
}

export function parseAssetType(input: string): string | null {
  const normalized: string = input.trim();

  if (/^0?[1-5]$/.test(normalized)) {
    return normalized.padStart(2, '0');
  }

  return null;
}

/**
 * Aceita valores no formato brasileiro ("2.500,00") ou internacional
 * ("2500.00"), além de números inteiros. Não aceita valores negativos.
 */
export function parseMoneyInput(input: string): Money | null {
  let normalized: string = input.trim();

  if (normalized.length === 0) {
    return null;
  }

  const hasComma: boolean = normalized.includes(',');
  const hasDot: boolean = normalized.includes('.');

  if (hasComma && hasDot) {
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  } else if (hasComma) {
    normalized = normalized.replace(/,/g, '.');
  }

  const value: number = Number(normalized);

  if (!Number.isFinite(value) || value < 0) {
    return null;
  }

  try {
    return Money.create(value);
  } catch {
    return null;
  }
}

export function isSkipPlate(input: string): boolean {
  const normalized: string = input.trim().toLowerCase();

  if (SKIP_PLATE_TOKENS.has(normalized)) {
    return true;
  }

  return (
    normalized.includes('sem placa') ||
    normalized.includes('nao tem') ||
    normalized.includes('não tem') ||
    normalized.includes('nao possui') ||
    normalized.includes('não possui')
  );
}

/** Normaliza e valida placa no padrão Mercosul ou no formato legado brasileiro. */
export function parsePlate(input: string): string | null {
  const normalized: string = input
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

  if (normalized.length !== 7) {
    return null;
  }

  const mercosul: RegExp = /^[A-Z]{3}\d[A-Z0-9]\d{2}$/;
  const legacy: RegExp = /^[A-Z]{3}\d{4}$/;

  return mercosul.test(normalized) || legacy.test(normalized) ? normalized : null;
}

export function toBrl(value: string): string {
  const money: Money = Money.create(value);
  const amount: string = money.toString();
  const [integer, cents]: string[] = amount.split('.');
  const grouped: string = integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${grouped},${cents}`;
}
