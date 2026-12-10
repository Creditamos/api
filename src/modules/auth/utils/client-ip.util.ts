import type { Request } from 'express';

/**
 * IP do visitante. Com `trust proxy` ligado (main.ts), o Express já resolve
 * `request.ip` pelo X-Forwarded-For dos proxies confiáveis; ler o primeiro
 * valor do cabeçalho deixaria o visitante forjar o IP (P46).
 */
export function clientIp(request: Request): string | undefined {
  return request.ip ?? request.socket?.remoteAddress;
}
