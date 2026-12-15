import { InvalidProposalStatusException, InvalidStatusTransitionException } from '../errors';

export enum ProposalStatusEnum {
  PENDING = 'PENDING',
  AWAITING_ACCEPTANCE = 'AWAITING_ACCEPTANCE',
  SUBMITTED = 'SUBMITTED',
  AWAITING_OPERATOR = 'AWAITING_OPERATOR',
  PENDING_INFO = 'PENDING_INFO',
  REVIEW = 'REVIEW',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
}

const VALID_TRANSITIONS: Record<ProposalStatusEnum, ProposalStatusEnum[]> = {
  [ProposalStatusEnum.PENDING]: [
    ProposalStatusEnum.REVIEW,
    ProposalStatusEnum.APPROVED,
    ProposalStatusEnum.REJECTED,
    ProposalStatusEnum.CANCELLED,
    ProposalStatusEnum.AWAITING_ACCEPTANCE,
  ],
  [ProposalStatusEnum.REVIEW]: [
    // F17: recusado por um banco, volta a aguardar o operador do próximo.
    ProposalStatusEnum.AWAITING_OPERATOR,
    ProposalStatusEnum.APPROVED,
    ProposalStatusEnum.REJECTED,
    ProposalStatusEnum.CANCELLED,
    ProposalStatusEnum.AWAITING_ACCEPTANCE,
  ],
  [ProposalStatusEnum.AWAITING_ACCEPTANCE]: [
    ProposalStatusEnum.SUBMITTED,
    ProposalStatusEnum.REJECTED,
    ProposalStatusEnum.CANCELLED,
  ],
  [ProposalStatusEnum.SUBMITTED]: [
    ProposalStatusEnum.AWAITING_OPERATOR,
    ProposalStatusEnum.PENDING_INFO,
    ProposalStatusEnum.REJECTED,
    ProposalStatusEnum.CANCELLED,
  ],
  [ProposalStatusEnum.AWAITING_OPERATOR]: [
    ProposalStatusEnum.APPROVED,
    ProposalStatusEnum.REJECTED,
    ProposalStatusEnum.PENDING_INFO,
    ProposalStatusEnum.CANCELLED,
  ],
  [ProposalStatusEnum.PENDING_INFO]: [
    ProposalStatusEnum.SUBMITTED,
    ProposalStatusEnum.AWAITING_OPERATOR,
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
    return this._status === ProposalStatusEnum.REVIEW;
  }

  public isAwaitingAcceptance(): boolean {
    return this._status === ProposalStatusEnum.AWAITING_ACCEPTANCE;
  }

  public isSubmitted(): boolean {
    return this._status === ProposalStatusEnum.SUBMITTED;
  }

  public isAwaitingOperator(): boolean {
    return this._status === ProposalStatusEnum.AWAITING_OPERATOR;
  }

  public isPendingInfo(): boolean {
    return this._status === ProposalStatusEnum.PENDING_INFO;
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
