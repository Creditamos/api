import type { Request } from 'express';

export function userAgent(request: Request): string | undefined {
  const header: string | string[] | undefined = request.headers['user-agent'];
  return Array.isArray(header) ? header[0] : header;
}
