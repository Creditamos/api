import { afterEach, describe, expect, it } from 'bun:test';
import { type ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import type { Request } from 'express';
import { WebhookSecretGuard } from './webhook-secret.guard';

const ENV_VAR: string = WebhookSecretGuard.ENV_VAR;

function buildRequest(providedSecret: string | undefined): Request {
  return {
    header: (name: string): string | undefined =>
      name === 'x-webhook-secret' ? providedSecret : undefined,
  } as unknown as Request;
}

function buildContext(request: Request): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function getStatus(error: unknown): number | undefined {
  if (error instanceof HttpException) {
    return error.getStatus();
  }
  return undefined;
}

afterEach(() => {
  delete process.env[ENV_VAR];
});

describe('WebhookSecretGuard', () => {
  it('allows a request with the configured secret header', () => {
    process.env[ENV_VAR] = 'correct-secret';
    const guard: WebhookSecretGuard = new WebhookSecretGuard();

    expect(guard.canActivate(buildContext(buildRequest('correct-secret')))).toBe(true);
  });

  it('rejects a request with a wrong secret', () => {
    process.env[ENV_VAR] = 'correct-secret';
    const guard: WebhookSecretGuard = new WebhookSecretGuard();

    try {
      guard.canActivate(buildContext(buildRequest('attacker-secret')));
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(getStatus(error)).toBe(HttpStatus.UNAUTHORIZED);
    }
  });

  it('rejects a request with a different-length secret without crashing', () => {
    process.env[ENV_VAR] = 'a-much-longer-secret';
    const guard: WebhookSecretGuard = new WebhookSecretGuard();

    try {
      guard.canActivate(buildContext(buildRequest('short')));
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(getStatus(error)).toBe(HttpStatus.UNAUTHORIZED);
    }
  });

  it('rejects a request without the secret header', () => {
    process.env[ENV_VAR] = 'correct-secret';
    const guard: WebhookSecretGuard = new WebhookSecretGuard();

    try {
      guard.canActivate(buildContext(buildRequest(undefined)));
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(getStatus(error)).toBe(HttpStatus.UNAUTHORIZED);
    }
  });

  it('fails closed when the webhook secret is not configured', () => {
    delete process.env[ENV_VAR];
    const guard: WebhookSecretGuard = new WebhookSecretGuard();

    try {
      guard.canActivate(buildContext(buildRequest('anything')));
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(getStatus(error)).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
    }
  });
});
