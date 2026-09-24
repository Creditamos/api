import { describe, expect, it } from 'bun:test';
import { InvalidProposalStatusException, InvalidStatusTransitionException } from '../errors';
import { ProposalStatus, ProposalStatusEnum } from './proposal-status.vo';

describe('ProposalStatus.create', () => {
  it('creates a status from a valid value', () => {
    expect(ProposalStatus.create('PENDING').value).toBe(ProposalStatusEnum.PENDING);
  });

  it('normalizes lowercase input', () => {
    expect(ProposalStatus.create('approved').value).toBe(ProposalStatusEnum.APPROVED);
  });

  it('rejects unknown statuses', () => {
    expect(() => ProposalStatus.create('banana')).toThrow(InvalidProposalStatusException);
    expect(() => ProposalStatus.create('CREATED')).toThrow(InvalidProposalStatusException);
  });
});

describe('ProposalStatus.transitionTo', () => {
  it('allows documented transitions', () => {
    const analyzing: ProposalStatus = ProposalStatus.create('PENDING').transitionTo(
      ProposalStatusEnum.REVIEW,
    );
    expect(analyzing.value).toBe(ProposalStatusEnum.REVIEW);

    const approved: ProposalStatus = analyzing.transitionTo(ProposalStatusEnum.APPROVED);
    expect(approved.value).toBe(ProposalStatusEnum.APPROVED);
  });

  it('walks the bot→aceite→portal→operator flow', () => {
    const awaitingAcceptance: ProposalStatus = ProposalStatus.create('PENDING').transitionTo(
      ProposalStatusEnum.AWAITING_ACCEPTANCE,
    );
    expect(awaitingAcceptance.value).toBe(ProposalStatusEnum.AWAITING_ACCEPTANCE);

    const submitted: ProposalStatus = awaitingAcceptance.transitionTo(ProposalStatusEnum.SUBMITTED);
    expect(submitted.value).toBe(ProposalStatusEnum.SUBMITTED);

    const awaitingOperator: ProposalStatus = submitted.transitionTo(
      ProposalStatusEnum.AWAITING_OPERATOR,
    );
    expect(awaitingOperator.value).toBe(ProposalStatusEnum.AWAITING_OPERATOR);

    const approved: ProposalStatus = awaitingOperator.transitionTo(ProposalStatusEnum.APPROVED);
    expect(approved.value).toBe(ProposalStatusEnum.APPROVED);
  });

  it('rejects illegal transitions', () => {
    expect(() =>
      ProposalStatus.create('APPROVED').transitionTo(ProposalStatusEnum.REJECTED),
    ).toThrow(InvalidStatusTransitionException);

    expect(() =>
      ProposalStatus.create('AWAITING_OPERATOR').transitionTo(
        ProposalStatusEnum.AWAITING_ACCEPTANCE,
      ),
    ).toThrow(InvalidStatusTransitionException);
  });

  it('rejects transitions from terminal states', () => {
    expect(() => ProposalStatus.create('REJECTED').transitionTo(ProposalStatusEnum.REVIEW)).toThrow(
      InvalidStatusTransitionException,
    );
  });
});

describe('ProposalStatus helpers', () => {
  it('flags terminal states', () => {
    expect(ProposalStatus.create('APPROVED').isTerminal()).toBe(true);
    expect(ProposalStatus.create('REJECTED').isTerminal()).toBe(true);
    expect(ProposalStatus.create('CANCELLED').isTerminal()).toBe(true);
    expect(ProposalStatus.create('PENDING').isTerminal()).toBe(false);
  });

  it('flags PENDING and REVIEW', () => {
    expect(ProposalStatus.create('PENDING').isPending()).toBe(true);
    expect(ProposalStatus.create('REVIEW').isAnalyzing()).toBe(true);
  });

  it('flags the new flow states', () => {
    expect(ProposalStatus.create('AWAITING_ACCEPTANCE').isAwaitingAcceptance()).toBe(true);
    expect(ProposalStatus.create('SUBMITTED').isSubmitted()).toBe(true);
    expect(ProposalStatus.create('AWAITING_OPERATOR').isAwaitingOperator()).toBe(true);
    expect(ProposalStatus.create('PENDING_INFO').isPendingInfo()).toBe(true);
  });

  it('compares and serializes', () => {
    const status: ProposalStatus = ProposalStatus.create('PENDING');
    expect(status.equals(ProposalStatus.create('pending'))).toBe(true);
    expect(status.equals(ProposalStatus.create('APPROVED'))).toBe(false);
    expect(status.toString()).toBe('PENDING');
    expect(status.toJSON()).toBe(ProposalStatusEnum.PENDING);
  });
});
