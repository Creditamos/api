import { HttpStatus } from '@nestjs/common';
import { DomainException } from './domain-exception';

export class ProposalNotFoundException extends DomainException {
  public constructor(identifier?: string) {
    const message: string = identifier
      ? `Proposal not found: ${identifier}`
      : 'Proposal not found';
    super(message, HttpStatus.NOT_FOUND);
  }
}
