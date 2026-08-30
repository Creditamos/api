import { HttpStatus } from '@nestjs/common';
import { DomainException } from './domain-exception';

export class ClientNotFoundException extends DomainException {
  public constructor(identifier?: string) {
    const message: string = identifier
      ? `Client not found: ${identifier}`
      : 'Client not found';
    super(message, HttpStatus.NOT_FOUND);
  }
}
