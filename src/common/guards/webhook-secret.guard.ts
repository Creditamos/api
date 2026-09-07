import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { constantTimeEquals } from '../utils/constant-time.util';

@Injectable()
export class WebhookSecretGuard implements CanActivate {
  private static readonly HEADER: string = 'x-webhook-secret';

  public static readonly ENV_VAR: string = 'EVOLUTION_WEBHOOK_SECRET';

  public canActivate(context: ExecutionContext): boolean {
    const request: Request = context.switchToHttp().getRequest<Request>();
    const expected: string | undefined = process.env[WebhookSecretGuard.ENV_VAR];

    if (!expected) {
      throw new HttpException('Webhook secret is not configured', HttpStatus.INTERNAL_SERVER_ERROR);
    }

    const provided: string | undefined = request.header(WebhookSecretGuard.HEADER);

    if (!constantTimeEquals(provided, expected)) {
      throw new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED);
    }

    return true;
  }
}
