import { HttpStatus } from '@nestjs/common';
import { DomainException } from './domain-exception';

export class InvalidRiskLevelException extends DomainException {
  public constructor(message: string = 'Invalid risk level') {
    super(message, HttpStatus.BAD_REQUEST);
  }
}
