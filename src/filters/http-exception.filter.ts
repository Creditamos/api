import {
  ForeignKeyConstraintViolationException,
  UniqueConstraintViolationException,
} from '@mikro-orm/core';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { HttpArgumentsHost } from '@nestjs/common/interfaces';
import type { Response } from 'express';
import { translateErrorMessage } from '../common/i18n/error-messages';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger: Logger = new Logger(HttpExceptionFilter.name);

  public catch(exception: unknown, host: ArgumentsHost): void {
    const ctx: HttpArgumentsHost = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let status: HttpStatus = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    let errors: Record<string, string[]> | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res: string | object = exception.getResponse();

      if (typeof res === 'string') {
        message = res;
      } else if (typeof res === 'object' && res !== null) {
        const body = res as Record<string, unknown>;
        message = (body.message as string | string[]) ?? message;
        if (body.errors && typeof body.errors === 'object') {
          errors = body.errors as Record<string, string[]>;
        } else if (Array.isArray(body.message)) {
          errors = this.formatValidationErrors(body.message as string[]);
        }
      }
    } else if (exception instanceof UniqueConstraintViolationException) {
      // P45: violação de unicidade no banco é conflito do usuário, não erro do servidor.
      status = HttpStatus.CONFLICT;
      message = 'Já existe um cadastro com esses dados.';
      this.logger.warn(`unique_violation ${exception.message}`);
    } else if (exception instanceof ForeignKeyConstraintViolationException) {
      status = HttpStatus.CONFLICT;
      message = 'Este registro está em uso por outros cadastros.';
      this.logger.warn(`foreign_key_violation ${exception.message}`);
    } else {
      const error: Error = exception instanceof Error ? exception : new Error(String(exception));
      this.logger.error(error.message, error.stack, 'unhandled_exception');
    }

    // P52: mensagens genéricas em inglês saem em português.
    message = Array.isArray(message)
      ? message.map(translateErrorMessage)
      : translateErrorMessage(message);

    response.status(status).json({
      statusCode: status,
      message,
      ...(errors ? { errors } : {}),
      timestamp: new Date().toISOString(),
    });
  }

  private formatValidationErrors(messages: string[]): Record<string, string[]> {
    const errors: Record<string, string[]> = {};
    for (const msg of messages) {
      const match: RegExpMatchArray | null = msg.match(/^(\w+)\s/);
      const field: string = match ? match[1] : 'field';
      if (!errors[field]) errors[field] = [];
      errors[field].push(msg);
    }
    return errors;
  }
}
