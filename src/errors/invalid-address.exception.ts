import { HttpStatus } from '@nestjs/common';
import { DomainException } from './domain-exception';

export class InvalidAddressException extends DomainException {
  public constructor(message: string = 'Invalid address') {
    super(message, HttpStatus.BAD_REQUEST);
  }
}
