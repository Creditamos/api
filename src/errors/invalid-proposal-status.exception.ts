import { HttpStatus } from '@nestjs/common';
import { DomainException } from './domain-exception';

export class InvalidProposalStatusException extends DomainException {
  public constructor(message: string = 'Invalid proposal status') {
    super(message, HttpStatus.BAD_REQUEST);
  }
}
