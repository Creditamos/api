import { InvalidPhoneException } from '../errors';

export class Phone {
  private static readonly MIN_DIGITS = 10;
  private static readonly MAX_DIGITS = 13;
  private static readonly BRAZIL_COUNTRY_CODE = '55';

  private readonly _digits: string;

  private constructor(digits: string) {
    this._digits = digits;
  }

  public get value(): string {
    return this._digits;
  }

  public static create(input: string): Phone {
    const digits: string = input.replace(/\D/g, '');

    if (digits.length < Phone.MIN_DIGITS || digits.length > Phone.MAX_DIGITS) {
      throw new InvalidPhoneException(
        `Phone must have between ${Phone.MIN_DIGITS} and ${Phone.MAX_DIGITS} digits`,
      );
    }

    if (!/^\d+$/.test(digits)) {
      throw new InvalidPhoneException('Phone must contain only digits');
    }

    return new Phone(digits);
  }

  public getValue(): string {
    return this._digits;
  }

  public getFormatted(): string {
    if (this._digits.length === 11) {
      return this._digits.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
    }

    if (this._digits.length === 10) {
      return this._digits.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3');
    }

    if (this._digits.length === 13) {
      return this._digits.replace(/(\d{2})(\d{2})(\d{5})(\d{4})/, '+$1 ($2) $3-$4');
    }

    if (this._digits.length === 12) {
      return this._digits.replace(/(\d{2})(\d{2})(\d{4})(\d{4})/, '+$1 ($2) $3-$4');
    }

    return this._digits;
  }

  public getInternational(): string {
    if (this._digits.startsWith(Phone.BRAZIL_COUNTRY_CODE)) {
      return `+${this._digits}`;
    }

    if (this._digits.length === 10 || this._digits.length === 11) {
      return `+${Phone.BRAZIL_COUNTRY_CODE}${this._digits}`;
    }

    return `+${this._digits}`;
  }

  public equals(other: Phone): boolean {
    return this._digits === other._digits;
  }

  public matches(other: Phone): boolean {
    return Phone.matches(this._digits, other._digits);
  }

  public static canonical(input: string): string {
    let digits: string = input.replace(/\D/g, '');

    if (digits.length >= 12 && digits.startsWith(Phone.BRAZIL_COUNTRY_CODE)) {
      digits = digits.slice(Phone.BRAZIL_COUNTRY_CODE.length);
    }

    return digits.replace(/^0+/, '');
  }

  /**
   * DDD + os últimos 8 dígitos de um número nacional (10 ou 11 dígitos), para
   * comparar o celular com e sem o 9 da frente. Outros tamanhos: `null`.
   */
  public static lineKey(input: string): string | null {
    const canonical: string = Phone.canonical(input);
    if (canonical.length === 11 && canonical[2] !== '9') return null;
    if (canonical.length !== 10 && canonical.length !== 11) return null;
    return canonical.slice(0, 2) + canonical.slice(-8);
  }

  /** Os últimos 8 dígitos, para buscar no banco candidatos ao mesmo número. */
  public static lastEight(input: string): string {
    return Phone.canonical(input).slice(-8);
  }

  public static matches(a: string | undefined | null, b: string | undefined | null): boolean {
    if (!a || !b) {
      return false;
    }

    const canonicalA: string = Phone.canonical(a);
    const canonicalB: string = Phone.canonical(b);

    if (canonicalA.length === 0 || canonicalB.length === 0) {
      return false;
    }

    if (canonicalA === canonicalB) {
      return true;
    }

    // O WhatsApp às vezes entrega o celular sem o 9 da frente (F11).
    const lineA: string | null = Phone.lineKey(canonicalA);
    if (lineA !== null && lineA === Phone.lineKey(canonicalB)) {
      return true;
    }

    const shortest: string = canonicalA.length <= canonicalB.length ? canonicalA : canonicalB;
    const longest: string = canonicalA.length <= canonicalB.length ? canonicalB : canonicalA;

    if (shortest.length < Phone.MIN_DIGITS) {
      return false;
    }

    return longest.endsWith(shortest);
  }

  public toString(): string {
    return this._digits;
  }

  public toJSON(): string {
    return this._digits;
  }
}
