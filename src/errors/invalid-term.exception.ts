import { HttpStatus } from '@nestjs/common';
import { DomainException } from './domain-exception';

export class InvalidTermException extends DomainException {
  public constructor(message: string = 'Invalid term') {
    super(message, HttpStatus.BAD_REQUEST);
  }
}
