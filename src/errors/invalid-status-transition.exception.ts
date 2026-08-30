import { HttpStatus } from '@nestjs/common';
import { DomainException } from './domain-exception';

export class InvalidStatusTransitionException extends DomainException {
  public constructor(message: string = 'Invalid status transition') {
    super(message, HttpStatus.CONFLICT);
  }
}
