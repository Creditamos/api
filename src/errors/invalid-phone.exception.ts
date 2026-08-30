import { HttpStatus } from '@nestjs/common';
import { DomainException } from './domain-exception';

export class InvalidPhoneException extends DomainException {
  public constructor(message: string = 'Invalid phone number') {
    super(message, HttpStatus.BAD_REQUEST);
  }
}
