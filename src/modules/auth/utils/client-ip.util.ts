import type { Request } from 'express';

export function clientIp(request: Request): string | undefined {
  const header: string | string[] | undefined = request.headers['x-forwarded-for'];
  const forwarded: string | undefined = Array.isArray(header) ? header[0] : header;

  if (forwarded && forwarded.length > 0) {
    return forwarded.split(',')[0]?.trim();
  }

  return request.socket?.remoteAddress;
}
