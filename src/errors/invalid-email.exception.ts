import { HttpStatus } from '@nestjs/common';
import { DomainException } from './domain-exception';

export class InvalidEmailException extends DomainException {
  public constructor(message: string = 'Invalid email') {
    super(message, HttpStatus.BAD_REQUEST);
  }
}
