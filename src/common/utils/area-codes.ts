/** F06: DDDs do Brasil, agrupados por estado. */
export const BRAZIL_AREA_CODES: ReadonlyArray<{ state: string; codes: readonly string[] }> = [
  { state: 'AC', codes: ['68'] },
  { state: 'AL', codes: ['82'] },
  { state: 'AM', codes: ['92', '97'] },
  { state: 'AP', codes: ['96'] },
  { state: 'BA', codes: ['71', '73', '74', '75', '77'] },
  { state: 'CE', codes: ['85', '88'] },
  { state: 'DF', codes: ['61'] },
  { state: 'ES', codes: ['27', '28'] },
  { state: 'GO', codes: ['62', '64'] },
  { state: 'MA', codes: ['98', '99'] },
  { state: 'MG', codes: ['31', '32', '33', '34', '35', '37', '38'] },
  { state: 'MS', codes: ['67'] },
  { state: 'MT', codes: ['65', '66'] },
  { state: 'PA', codes: ['91', '93', '94'] },
  { state: 'PB', codes: ['83'] },
  { state: 'PE', codes: ['81', '87'] },
  { state: 'PI', codes: ['86', '89'] },
  { state: 'PR', codes: ['41', '42', '43', '44', '45', '46'] },
  { state: 'RJ', codes: ['21', '22', '24'] },
  { state: 'RN', codes: ['84'] },
  { state: 'RO', codes: ['69'] },
  { state: 'RR', codes: ['95'] },
  { state: 'RS', codes: ['51', '53', '54', '55'] },
  { state: 'SC', codes: ['47', '48', '49'] },
  { state: 'SE', codes: ['79'] },
  { state: 'SP', codes: ['11', '12', '13', '14', '15', '16', '17', '18', '19'] },
  { state: 'TO', codes: ['63'] },
];

export const ALL_AREA_CODES: readonly string[] = BRAZIL_AREA_CODES.flatMap(
  (group) => group.codes,
).sort();

const AREA_CODE_SET: ReadonlySet<string> = new Set(ALL_AREA_CODES);

export function isAreaCode(value: string): boolean {
  return AREA_CODE_SET.has(value);
}

/**
 * DDD de um telefone brasileiro (com ou sem +55), ou `null` quando o número
 * não é nacional ou o DDD não existe.
 */
export function areaCodeOf(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let digits: string = phone.replace(/\D/g, '');
  if (digits.length >= 12 && digits.startsWith('55')) digits = digits.slice(2);
  digits = digits.replace(/^0+/, '');
  if (digits.length !== 10 && digits.length !== 11) return null;
  const code: string = digits.slice(0, 2);
  return isAreaCode(code) ? code : null;
}
