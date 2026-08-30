import { HttpStatus } from '@nestjs/common';
import { DomainException } from './domain-exception';

export class InvalidCreditScoreException extends DomainException {
  public constructor(message: string = 'Invalid credit score') {
    super(message, HttpStatus.BAD_REQUEST);
  }
}
