import Decimal from 'decimal.js';
import { InvalidPercentageException } from '../errors';

Decimal.set({ precision: 30, rounding: Decimal.ROUND_HALF_UP });

export class Percentage {
  private static readonly MIN: Decimal = new Decimal(0);
  private static readonly MAX: Decimal = new Decimal(100);

  private readonly _value: Decimal;

  private constructor(value: Decimal) {
    this._value = value;
  }

  public get value(): Decimal {
    return this._value;
  }

  public static create(value: string | number | Decimal): Percentage {
    const decimal: Decimal =
      value instanceof Decimal ? value : new Decimal(value);

    if (decimal.isNaN() || !decimal.isFinite()) {
      throw new InvalidPercentageException('Invalid percentage value');
    }

    if (decimal.isNegative()) {
      throw new InvalidPercentageException('Percentage cannot be negative');
    }

    if (decimal.greaterThan(Percentage.MAX)) {
      throw new InvalidPercentageException('Percentage cannot exceed 100');
    }

    return new Percentage(decimal.toDecimalPlaces(4));
  }

  public static zero(): Percentage {
    return new Percentage(new Decimal(0));
  }

  public add(other: Percentage): Percentage {
    const result: Decimal = this._value.plus(other._value);
    if (result.greaterThan(Percentage.MAX)) {
      throw new InvalidPercentageException('Result exceeds 100%');
    }
    return new Percentage(result);
  }

  public subtract(other: Percentage): Percentage {
    const result: Decimal = this._value.minus(other._value);
    if (result.isNegative()) {
      throw new InvalidPercentageException('Result cannot be negative');
    }
    return new Percentage(result);
  }

  public multiply(factor: number | Decimal): Percentage {
    const result: Decimal = this._value.mul(factor);
    if (result.greaterThan(Percentage.MAX)) {
      throw new InvalidPercentageException('Result exceeds 100%');
    }
    return new Percentage(result);
  }

  public toDecimal(): Decimal {
    return this._value.dividedBy(100);
  }

  public toFixed(places: number = 2): string {
    return this._value.toFixed(places);
  }

  public toNumber(): number {
    return this._value.toNumber();
  }

  public equals(other: Percentage): boolean {
    return this._value.equals(other._value);
  }

  public isZero(): boolean {
    return this._value.isZero();
  }

  public toString(): string {
    return this._value.toFixed(2);
  }

  public toJSON(): string {
    return this._value.toFixed(2);
  }
}
