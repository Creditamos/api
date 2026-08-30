import { InvalidProposalStatusException, InvalidStatusTransitionException } from '../errors';

export enum ProposalStatusEnum {
  PENDING = 'PENDING',
  ANALYZING = 'ANALYZING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
}

const VALID_TRANSITIONS: Record<ProposalStatusEnum, ProposalStatusEnum[]> = {
  [ProposalStatusEnum.PENDING]: [
    ProposalStatusEnum.ANALYZING,
    ProposalStatusEnum.APPROVED,
    ProposalStatusEnum.REJECTED,
    ProposalStatusEnum.CANCELLED,
  ],
  [ProposalStatusEnum.ANALYZING]: [
    ProposalStatusEnum.APPROVED,
    ProposalStatusEnum.REJECTED,
    ProposalStatusEnum.CANCELLED,
  ],
  [ProposalStatusEnum.APPROVED]: [ProposalStatusEnum.CANCELLED],
  [ProposalStatusEnum.REJECTED]: [],
  [ProposalStatusEnum.CANCELLED]: [],
};

export class ProposalStatus {
  private readonly _status: ProposalStatusEnum;

  private constructor(status: ProposalStatusEnum) {
    this._status = status;
  }

  public get value(): ProposalStatusEnum {
    return this._status;
  }

  public static create(status: string): ProposalStatus {
    const normalized: string = status.toUpperCase() as ProposalStatusEnum;

    if (!Object.values(ProposalStatusEnum).includes(normalized as ProposalStatusEnum)) {
      throw new InvalidProposalStatusException(
        `Invalid status: ${status}. Allowed: ${Object.values(ProposalStatusEnum).join(', ')}`,
      );
    }

    return new ProposalStatus(normalized as ProposalStatusEnum);
  }

  public canTransitionTo(target: ProposalStatusEnum): boolean {
    return VALID_TRANSITIONS[this._status].includes(target);
  }

  public transitionTo(target: ProposalStatusEnum): ProposalStatus {
    if (!this.canTransitionTo(target)) {
      throw new InvalidStatusTransitionException(
        `Cannot transition from ${this._status} to ${target}`,
      );
    }
    return new ProposalStatus(target);
  }

  public isTerminal(): boolean {
    return (
      this._status === ProposalStatusEnum.APPROVED ||
      this._status === ProposalStatusEnum.REJECTED ||
      this._status === ProposalStatusEnum.CANCELLED
    );
  }

  public isPending(): boolean {
    return this._status === ProposalStatusEnum.PENDING;
  }

  public isAnalyzing(): boolean {
    return this._status === ProposalStatusEnum.ANALYZING;
  }

  public equals(other: ProposalStatus): boolean {
    return this._status === other._status;
  }

  public toString(): string {
    return this._status;
  }

  public toJSON(): ProposalStatusEnum {
    return this._status;
  }
}
