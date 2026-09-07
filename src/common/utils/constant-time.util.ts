import { createHash, timingSafeEqual } from 'node:crypto';

export function constantTimeEquals(
  provided: string | undefined,
  expected: string | undefined,
): boolean {
  if (!provided || !expected) {
    return false;
  }

  const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

  return timingSafeEqual(digest(provided), digest(expected));
}
