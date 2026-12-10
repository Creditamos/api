import { describe, expect, it } from 'bun:test';
import { VisitorThrottlerGuard } from './visitor-throttler.guard';

class TestableGuard extends VisitorThrottlerGuard {
  public track(req: Record<string, unknown>): Promise<string> {
    return this.getTracker(req);
  }
}

const guard = Object.create(TestableGuard.prototype) as TestableGuard;

describe('P46 — limite por visitante', () => {
  it('login conta por IP + e-mail', async () => {
    const key = await guard.track({
      ip: '203.0.113.5',
      originalUrl: '/api/auth/login',
      body: { email: ' Ana@Example.com ' },
    });
    expect(key).toBe('203.0.113.5:ana@example.com');
  });

  it('demais rotas contam pelo IP do visitante', async () => {
    const key = await guard.track({ ip: '198.51.100.7', originalUrl: '/api/leads', body: {} });
    expect(key).toBe('198.51.100.7');
  });
});
