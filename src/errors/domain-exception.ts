import { HttpException, HttpStatus } from '@nestjs/common';

export class DomainException extends HttpException {
  public constructor(message: string, status: HttpStatus = HttpStatus.BAD_REQUEST) {
    super(message, status);
  }
}
