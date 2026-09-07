import { afterEach, describe, expect, it } from 'bun:test';
import { type ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ApiKeyGuard } from './api-key.guard';

const API_KEY_ENV: string = 'API_KEY';

function buildReflector(isPublic: boolean = false): Reflector {
  return {
    getAllAndOverride: () => (isPublic ? true : undefined),
  } as unknown as Reflector;
}

function buildRequest(providedKey: string | undefined): Request {
  return {
    header: (name: string): string | undefined => (name === 'x-api-key' ? providedKey : undefined),
  } as unknown as Request;
}

function buildContext(request: Request): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

function getStatus(error: unknown): number | undefined {
  if (error instanceof HttpException) {
    return error.getStatus();
  }
  return undefined;
}

afterEach(() => {
  delete process.env[API_KEY_ENV];
});

describe('ApiKeyGuard', () => {
  it('allows a request with the configured key', () => {
    process.env[API_KEY_ENV] = 'correct-key';
    const guard: ApiKeyGuard = new ApiKeyGuard(buildReflector());

    expect(guard.canActivate(buildContext(buildRequest('correct-key')))).toBe(true);
  });

  it('rejects a request with a wrong key', () => {
    process.env[API_KEY_ENV] = 'correct-key';
    const guard: ApiKeyGuard = new ApiKeyGuard(buildReflector());

    try {
      guard.canActivate(buildContext(buildRequest('attacker-key')));
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(getStatus(error)).toBe(HttpStatus.UNAUTHORIZED);
    }
  });

  it('rejects a request with a different-length key without throwing a non-HTTP error', () => {
    process.env[API_KEY_ENV] = 'a-much-longer-secret';
    const guard: ApiKeyGuard = new ApiKeyGuard(buildReflector());

    try {
      guard.canActivate(buildContext(buildRequest('short')));
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(getStatus(error)).toBe(HttpStatus.UNAUTHORIZED);
    }
  });

  it('rejects a request without the header', () => {
    process.env[API_KEY_ENV] = 'correct-key';
    const guard: ApiKeyGuard = new ApiKeyGuard(buildReflector());

    try {
      guard.canActivate(buildContext(buildRequest(undefined)));
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(getStatus(error)).toBe(HttpStatus.UNAUTHORIZED);
    }
  });

  it('fails closed when the API key is not configured', () => {
    delete process.env[API_KEY_ENV];
    const guard: ApiKeyGuard = new ApiKeyGuard(buildReflector());

    try {
      guard.canActivate(buildContext(buildRequest('anything')));
      expect.unreachable('should have thrown');
    } catch (error) {
      expect(getStatus(error)).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
    }
  });

  it('allows public routes without a key', () => {
    process.env[API_KEY_ENV] = 'correct-key';
    const guard: ApiKeyGuard = new ApiKeyGuard(buildReflector(true));

    expect(guard.canActivate(buildContext(buildRequest(undefined)))).toBe(true);
  });
});
