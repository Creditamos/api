import { HttpStatus } from '@nestjs/common';
import { DomainException } from './domain-exception';

export class InvalidPercentageException extends DomainException {
  public constructor(message: string = 'Invalid percentage') {
    super(message, HttpStatus.BAD_REQUEST);
  }
}
