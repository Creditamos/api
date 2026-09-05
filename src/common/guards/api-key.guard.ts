import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from '../metadata/public.metadata';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  private static readonly HEADER: string = 'x-api-key';

  public constructor(
    private readonly reflector: Reflector
  ) {}

  public canActivate(context: ExecutionContext): boolean {
    const isPublic: boolean = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request: Request = context.switchToHttp().getRequest<Request>();
    const expected: string | undefined = process.env.API_KEY;

    if (!expected) {
      throw new HttpException('API key is not configured', HttpStatus.INTERNAL_SERVER_ERROR);
    }

    const provided: string | undefined = request.header(ApiKeyGuard.HEADER);

    if (!provided || provided !== expected) {
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }

    return true;
  }
}
