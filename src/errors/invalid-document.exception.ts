import { HttpStatus } from '@nestjs/common';
import { DomainException } from './domain-exception';

export class InvalidDocumentException extends DomainException {
  public constructor(message: string = 'Invalid document') {
    super(message, HttpStatus.BAD_REQUEST);
  }
}
