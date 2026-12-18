import { Money } from '../../../value-objects/money.vo';
import type { ClientPersonType } from '../../clients/entities/client-class.entity';
import type { AssetType } from '../../proposals/entities/credit-proposal.entity';

export type ProductType = 'FINANCIAMENTO' | 'REFINANCIAMENTO' | 'SAUDE';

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

/**
 * As chaves passam por `normalizeAssetToken`, então são grafadas sem acento.
 * Os rótulos espelham ASSET_TYPE_LABELS.
 */
const ASSET_TYPE_TOKENS: ReadonlyMap<string, AssetType> = new Map([
  ['01', '01'],
  ['1', '01'],
  ['caminhao', '01'],
  ['02', '02'],
  ['2', '02'],
  ['carro', '02'],
  ['automovel', '02'],
  ['03', '03'],
  ['3', '03'],
  ['moto', '03'],
  ['motocicleta', '03'],
  ['04', '04'],
  ['4', '04'],
  ['implemento', '04'],
  ['05', '05'],
  ['5', '05'],
  ['outro', '05'],
  ['outra', '05'],
]);

function normalizeAssetToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

const PRODUCT_TYPE_TOKENS: ReadonlyMap<string, ProductType> = new Map([
  ['01', 'FINANCIAMENTO'],
  ['1', 'FINANCIAMENTO'],
  ['financiamento', 'FINANCIAMENTO'],
  ['cdcfinanciamento', 'FINANCIAMENTO'],
  ['cdc1', 'FINANCIAMENTO'],
  ['1cdcfinanciamento', 'FINANCIAMENTO'],
  ['02', 'REFINANCIAMENTO'],
  ['2', 'REFINANCIAMENTO'],
  ['refinanciamento', 'REFINANCIAMENTO'],
  ['cdcrefinanciamento', 'REFINANCIAMENTO'],
  ['cdc2', 'REFINANCIAMENTO'],
  ['2cdcrefinanciamento', 'REFINANCIAMENTO'],
]);

export function parseProductType(input: string): ProductType | null {
  const normalized: string = input
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
  return PRODUCT_TYPE_TOKENS.get(normalized) ?? null;
}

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

export function parseAssetType(input: string): AssetType | null {
  return ASSET_TYPE_TOKENS.get(normalizeAssetToken(input)) ?? null;
}

/**
 * Aceita valores no formato brasileiro ("2.500,00") ou internacional
 * ("2500.00"), além de números inteiros. Não aceita valores negativos.
 */
export function parseMoneyInput(input: string): Money | null {
  let normalized = input.replace(/[^\d.,]/g, '');

  if (normalized.length === 0) {
    return null;
  }

  const lastCommaIndex = normalized.lastIndexOf(',');
  const lastDotIndex = normalized.lastIndexOf('.');
  const hasComma = lastCommaIndex !== -1;
  const hasDot = lastDotIndex !== -1;

  if (hasComma && hasDot) {
    if (lastCommaIndex > lastDotIndex) {
      normalized = normalized.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = normalized.replace(/,/g, '');
    }
  } else if (hasComma) {
    const parts = normalized.split(',');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      normalized = normalized.replace(/,/g, '');
    } else {
      normalized = normalized.replace(',', '.');
    }
  } else if (hasDot) {
    const parts = normalized.split('.');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      normalized = normalized.replace(/\./g, '');
    }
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

/**
 * F23: linhas de produto que o bot sabe conduzir, pelo código da subclasse de
 * produto. O parceiro vê só as que estão habilitadas no cadastro dele.
 */
export interface BotProductLine {
  code: string;
  type: ProductType;
  label: string;
}

export const BOT_PRODUCT_LINES: readonly BotProductLine[] = [
  { code: '1.1', type: 'FINANCIAMENTO', label: 'Financiamento (CDC)' },
  { code: '1.7', type: 'REFINANCIAMENTO', label: 'Refinanciamento de veículo' },
  { code: '2.1', type: 'SAUDE', label: 'Seguro Saúde' },
];

/**
 * Nome do produto para o parceiro e o cliente, igual ao do menu do bot (o
 * nome da subclasse no painel pode ser outro, ex.: "Refinanciamento Veículo").
 */
export function productLineLabel(
  code: string | null | undefined,
  fallback: string | null | undefined,
): string | null {
  return BOT_PRODUCT_LINES.find((line) => line.code === code)?.label ?? fallback ?? null;
}

/** Linhas do bot habilitadas, na ordem do bot, a partir dos códigos do parceiro. */
export function botLinesFor(codes: readonly string[]): BotProductLine[] {
  return BOT_PRODUCT_LINES.filter((line) => codes.includes(line.code));
}

/** Escolha do parceiro no menu: o número da opção ou o nome do produto. */
export function pickProductLine(
  input: string,
  options: readonly ProductType[],
): ProductType | null {
  const trimmed: string = input.trim();
  if (/^\d+$/.test(trimmed)) {
    const index: number = Number(trimmed);
    return index >= 1 && index <= options.length ? options[index - 1] : null;
  }
  const byName: ProductType | null = parseProductType(trimmed);
  return byName && options.includes(byName) ? byName : null;
}

export type BirthDateResult =
  | { ok: true; value: string }
  | { ok: false; reason: 'invalid' | 'underage' };

const MIN_AGE: number = 18;
const MAX_AGE: number = 120;

/**
 * F12/F28: data de nascimento digitada no WhatsApp (dd/mm/aaaa, com /, - ou .,
 * ou só os 8 dígitos). Precisa ser uma data real e de quem tem 18 anos ou mais.
 * Devolve AAAA-MM-DD.
 */
export function parseBirthDate(input: string, today: Date = new Date()): BirthDateResult {
  const match: RegExpExecArray | null =
    /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(input.trim()) ??
    /^(\d{2})(\d{2})(\d{4})$/.exec(input.trim());
  if (!match) return { ok: false, reason: 'invalid' };

  const day: number = Number(match[1]);
  const month: number = Number(match[2]);
  const year: number = Number(match[3]);
  const date: Date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return { ok: false, reason: 'invalid' };
  }

  const nowYear: number = today.getUTCFullYear();
  const birthdayPassed: boolean =
    today.getUTCMonth() > month - 1 ||
    (today.getUTCMonth() === month - 1 && today.getUTCDate() >= day);
  const age: number = nowYear - year - (birthdayPassed ? 0 : 1);
  if (age < 0 || age > MAX_AGE) return { ok: false, reason: 'invalid' };
  if (age < MIN_AGE) return { ok: false, reason: 'underage' };

  const pad = (value: number): string => String(value).padStart(2, '0');
  return { ok: true, value: `${year}-${pad(month)}-${pad(day)}` };
}

/**
 * F28: nome provisório da empresa quando a Receita não respondeu. O operador
 * confirma a razão social depois.
 */
export function pendingCompanyName(cnpj: string): string {
  const digits: string = cnpj.replace(/\D/g, '');
  const formatted: string =
    digits.length === 14
      ? digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
      : digits;
  return `Razão social a confirmar (CNPJ ${formatted})`;
}

// ── F13: conta corrente do cliente ───────────────────────────────────────────

/** Código do banco (COMPE) com 3 números: "1" vira "001". Só números. */
export function parseBankCode(text: string): string | null {
  const value: string = text.trim();
  if (!/^\d{1,3}$/.test(value)) return null;
  const code: string = value.padStart(3, '0');
  return code === '000' ? null : code;
}

/** Agência com até 5 números e, se houver, o dígito ("1234" ou "1234-5"). */
export function parseAgency(text: string): string | null {
  const value: string = text.replace(/[\s.]/g, '');
  const match: RegExpExecArray | null = /^(\d{1,5})(?:-([\dxX]))?$/.exec(value);
  if (!match || /^0+$/.test(match[1])) return null;
  return match[2] ? `${match[1]}-${match[2].toUpperCase()}` : match[1];
}

/**
 * Conta corrente com o dígito: "12345-6", ou "123456" (o último número é o
 * dígito). Até 12 números antes do dígito.
 */
export function parseAccount(text: string): { account: string; digit: string } | null {
  const value: string = text.replace(/[\s.]/g, '');
  const match: RegExpExecArray | null = /^(\d{1,12})-?([\dxX])$/.exec(value);
  if (!match || /^0+$/.test(match[1])) return null;
  return { account: match[1], digit: match[2].toUpperCase() };
}

// ── F14: Refinanciamento ─────────────────────────────────────────────────────

/** Ano de fabricação com 4 números, entre 1950 e o ano que vem. */
export function parseVehicleYear(text: string, now: Date = new Date()): number | null {
  const value: string = text.trim();
  if (!/^\d{4}$/.test(value)) return null;
  const year: number = Number.parseInt(value, 10);
  return year >= 1950 && year <= now.getFullYear() + 1 ? year : null;
}

/** Marca e modelo em texto livre: de 2 a 120 caracteres, com alguma letra. */
export function parseVehicleModel(text: string): string | null {
  const value: string = text.trim().replace(/\s+/g, ' ');
  if (value.length < 2 || value.length > 120 || !/\p{L}/u.test(value)) return null;
  return value;
}

/**
 * F42: celular do cliente para o link de autorização. Só aceita números com
 * espaço, parênteses, hífen, ponto ou "+"; qualquer letra recusa (antes a letra
 * era descartada e sobrava o número de outra pessoa). Exige DDD + 9 + 8
 * números, com ou sem o 55 na frente. Devolve os 11 números ou null.
 */
export function parseMobilePhone(text: string): string | null {
  const value: string = text.trim();
  if (!/^[\d\s().+-]+$/.test(value)) return null;
  let digits: string = value.replace(/\D/g, '');
  if (digits.length === 13 && digits.startsWith('55')) digits = digits.slice(2);
  if (digits.length !== 11) return null;
  if (!/^[1-9][1-9]9\d{8}$/.test(digits)) return null;
  return digits;
}

/**
 * F43: nome completo, sem números: nome e sobrenome (pelo menos duas palavras
 * com letras, a primeira com 2 letras ou mais). "olá" ou "Bianca" sozinhos não valem.
 */
export function isValidPersonName(text: string): boolean {
  const value: string = text.trim();
  if (/\d/.test(value)) return false;
  const words: string[] = value.split(/\s+/).filter((word) => /\p{L}/u.test(word));
  if (words.length < 2) return false;
  return (words[0].match(/\p{L}/gu) ?? []).length >= 2;
}
