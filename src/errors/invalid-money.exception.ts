import { HttpStatus } from '@nestjs/common';
import { DomainException } from './domain-exception';

export class InvalidMoneyException extends DomainException {
  public constructor(message: string = 'Invalid monetary value') {
    super(message, HttpStatus.BAD_REQUEST);
  }
}
