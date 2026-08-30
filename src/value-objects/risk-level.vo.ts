import { InvalidRiskLevelException } from '../errors';

export enum RiskLevelEnum {
  A = 'A',
  B = 'B',
  C = 'C',
  D = 'D',
  E = 'E',
}

const RISK_ORDER: Record<RiskLevelEnum, number> = {
  [RiskLevelEnum.A]: 1,
  [RiskLevelEnum.B]: 2,
  [RiskLevelEnum.C]: 3,
  [RiskLevelEnum.D]: 4,
  [RiskLevelEnum.E]: 5,
};

export class RiskLevel {
  private readonly _level: RiskLevelEnum;

  private constructor(level: RiskLevelEnum) {
    this._level = level;
  }

  public get value(): RiskLevelEnum {
    return this._level;
  }

  public static create(level: string): RiskLevel {
    const normalized: string = level.toUpperCase() as RiskLevelEnum;

    if (!Object.values(RiskLevelEnum).includes(normalized as RiskLevelEnum)) {
      throw new InvalidRiskLevelException(
        `Invalid risk level: ${level}. Allowed: ${Object.values(RiskLevelEnum).join(', ')}`,
      );
    }

    return new RiskLevel(normalized as RiskLevelEnum);
  }

  public isHigherRiskThan(other: RiskLevel): boolean {
    return RISK_ORDER[this._level] > RISK_ORDER[other._level];
  }

  public isLowerRiskThan(other: RiskLevel): boolean {
    return RISK_ORDER[this._level] < RISK_ORDER[other._level];
  }

  public isAtMost(maxLevel: RiskLevelEnum): boolean {
    return RISK_ORDER[this._level] <= RISK_ORDER[maxLevel];
  }

  public equals(other: RiskLevel): boolean {
    return this._level === other._level;
  }

  public toString(): string {
    return this._level;
  }

  public toJSON(): RiskLevelEnum {
    return this._level;
  }
}
