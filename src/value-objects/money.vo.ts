import Decimal from 'decimal.js';
import { InvalidMoneyException } from '../errors';

Decimal.set({ precision: 30, rounding: Decimal.ROUND_HALF_UP });

export class Money {
  private readonly _amount: Decimal;

  private constructor(amount: Decimal) {
    this._amount = amount;
  }

  public get amount(): Decimal {
    return this._amount;
  }

  public static create(value: string | number | Decimal): Money {
    const amount: Decimal = value instanceof Decimal ? value : new Decimal(value);

    if (amount.isNaN() || !amount.isFinite()) {
      throw new InvalidMoneyException('Invalid monetary value');
    }

    if (amount.isNegative()) {
      throw new InvalidMoneyException('Monetary value cannot be negative');
    }

    const money: Money = new this(amount.toDecimalPlaces(2));
    return money;
  }

  public static zero(): Money {
    return new this(new Decimal(0));
  }

  public add(other: Money): Money {
    return Money.create(this._amount.plus(other._amount));
  }

  public subtract(other: Money): Money {
    const result: Decimal = this._amount.minus(other._amount);
    if (result.isNegative()) {
      throw new InvalidMoneyException('Result cannot be negative');
    }
    return Money.create(result);
  }

  public multiply(factor: number | Decimal): Money {
    return Money.create(this._amount.mul(factor));
  }

  public equals(other: Money): boolean {
    return this._amount.equals(other._amount);
  }

  public isGreaterThan(other: Money): boolean {
    return this._amount.greaterThan(other._amount);
  }

  public isGreaterThanOrEqual(other: Money): boolean {
    return this._amount.greaterThanOrEqualTo(other._amount);
  }

  public isLessThan(other: Money): boolean {
    return this._amount.lessThan(other._amount);
  }

  public isZero(): boolean {
    return this._amount.isZero();
  }

  public toNumber(): number {
    return this._amount.toNumber();
  }

  public toString(): string {
    return this._amount.toFixed(2);
  }

  public toJSON(): string {
    return this._amount.toFixed(2);
  }
}
