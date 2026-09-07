import { HttpStatus } from '@nestjs/common';
import { DomainException } from './domain-exception';

export class InactiveCompanyException extends DomainException {
  public constructor(companyName?: string) {
    const message: string = companyName
      ? `Company is inactive: ${companyName}`
      : 'Company is inactive';
    super(message, HttpStatus.FORBIDDEN);
  }
}
