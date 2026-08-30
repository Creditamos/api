import { InvalidTermException } from '../errors';

export class Term {
  private readonly _months: number;

  private constructor(months: number) {
    this._months = months;
  }

  public get value(): number {
    return this._months;
  }

  public static create(months: number): Term {
    if (!Number.isInteger(months)) {
      throw new InvalidTermException('Term must be an integer');
    }

    if (months <= 0) {
      throw new InvalidTermException('Term must be greater than zero');
    }

    return new Term(months);
  }

  public getMonths(): number {
    return this._months;
  }

  public getYears(): number {
    return Math.floor(this._months / 12);
  }

  public isGreaterThan(other: Term): boolean {
    return this._months > other._months;
  }

  public isLessThan(other: Term): boolean {
    return this._months < other._months;
  }

  public equals(other: Term): boolean {
    return this._months === other._months;
  }

  public toString(): string {
    return String(this._months);
  }

  public toJSON(): number {
    return this._months;
  }
}
