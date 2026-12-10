import { describe, expect, it } from 'bun:test';
import {
  ForeignKeyConstraintViolationException,
  UniqueConstraintViolationException,
} from '@mikro-orm/core';
import type { ArgumentsHost } from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter';

function run(exception: unknown): { status: number; body: Record<string, unknown> } {
  const result = { status: 0, body: {} as Record<string, unknown> };
  const response = {
    status(code: number) {
      result.status = code;
      return this;
    },
    json(body: Record<string, unknown>) {
      result.body = body;
    },
  };
  const host = {
    switchToHttp: () => ({ getResponse: () => response }),
  } as unknown as ArgumentsHost;
  new HttpExceptionFilter().catch(exception, host);
  return result;
}

describe('P45 — erros de banco viram resposta clara', () => {
  it('unicidade violada responde 409 em português', () => {
    const { status, body } = run(
      new UniqueConstraintViolationException(new Error('duplicate key')),
    );
    expect(status).toBe(409);
    expect(body.message).toBe('Já existe um cadastro com esses dados.');
  });

  it('registro em uso responde 409', () => {
    const { status } = run(new ForeignKeyConstraintViolationException(new Error('fk')));
    expect(status).toBe(409);
  });

  it('erro desconhecido continua 500', () => {
    expect(run(new Error('boom')).status).toBe(500);
  });
});
