import { InvalidCreditScoreException } from '../errors';

export enum CreditScoreRange {
  BAD = 'BAD',
  REGULAR = 'REGULAR',
  GOOD = 'GOOD',
  EXCELLENT = 'EXCELLENT',
}

export class CreditScore {
  private static readonly MIN = 0;
  private static readonly MAX = 1000;

  private readonly _score: number;

  private constructor(score: number) {
    this._score = score;
  }

  public get value(): number {
    return this._score;
  }

  public static create(score: number): CreditScore {
    if (!Number.isInteger(score)) {
      throw new InvalidCreditScoreException('Credit score must be an integer');
    }

    if (score < CreditScore.MIN || score > CreditScore.MAX) {
      throw new InvalidCreditScoreException(
        `Credit score must be between ${CreditScore.MIN} and ${CreditScore.MAX}`,
      );
    }

    return new CreditScore(score);
  }

  public getRange(): CreditScoreRange {
    if (this._score <= 300) return CreditScoreRange.BAD;
    if (this._score <= 600) return CreditScoreRange.REGULAR;
    if (this._score <= 800) return CreditScoreRange.GOOD;
    return CreditScoreRange.EXCELLENT;
  }

  public isBad(): boolean {
    return this._score <= 300;
  }

  public isRegular(): boolean {
    return this._score > 300 && this._score <= 600;
  }

  public isGood(): boolean {
    return this._score > 600 && this._score <= 800;
  }

  public isExcellent(): boolean {
    return this._score > 800;
  }

  public isGreaterThanOrEqual(other: CreditScore): boolean {
    return this._score >= other._score;
  }

  public isLessThan(other: CreditScore): boolean {
    return this._score < other._score;
  }

  public equals(other: CreditScore): boolean {
    return this._score === other._score;
  }

  public toString(): string {
    return String(this._score);
  }

  public toJSON(): number {
    return this._score;
  }
}
