export const SESSION_COOKIE_NAME = 'creditamos_session';

export interface SessionConfig {
  cookieName: string;
  ttlHours: number;
  ttlSeconds: number;
  secure: boolean;
  /** Origens consideradas legítimas para requisições autenticadas (CSRF/Origin). */
  allowedOrigins: string[];
}

function parseTtlHours(raw: string | undefined): number {
  const parsed: number = Number.parseInt(raw ?? '', 10);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 8;
  }

  return parsed;
}

function parseOrigins(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean);
}

export function loadSessionConfig(): SessionConfig {
  const siteUrl: string = (process.env.SITE_URL ?? '').trim().replace(/\/$/, '');
  const corsOrigins: string[] = parseOrigins(process.env.CORS_ORIGINS);

  // Secure deriva do esquema público do site: cookies Secure sobre HTTP
  // seriam descartados pelo browser. Sem SITE_URL, assume produção.
  const secure: boolean = siteUrl
    ? siteUrl.startsWith('https://')
    : process.env.NODE_ENV === 'production';

  const allowedOrigins: string[] = [...new Set([...corsOrigins, ...(siteUrl ? [siteUrl] : [])])];

  return {
    cookieName: SESSION_COOKIE_NAME,
    ttlHours: parseTtlHours(process.env.SESSION_TTL_HOURS),
    ttlSeconds: parseTtlHours(process.env.SESSION_TTL_HOURS) * 3600,
    secure,
    allowedOrigins,
  };
}
