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
      return this._digits.replace(
        /(\d{2})(\d{2})(\d{5})(\d{4})/,
        '+$1 ($2) $3-$4',
      );
    }

    if (this._digits.length === 12) {
      return this._digits.replace(
        /(\d{2})(\d{2})(\d{4})(\d{4})/,
        '+$1 ($2) $3-$4',
      );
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

  public toString(): string {
    return this._digits;
  }

  public toJSON(): string {
    return this._digits;
  }
}
