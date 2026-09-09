import { isSameSite } from "./is-same-site.util";

export function isOriginAllowed(origin: string, allowedOrigins: string[]): boolean {
  let parsed: URL;

  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  return allowedOrigins.some((allowed) => {
    try {
      return isSameSite(parsed, new URL(allowed));
    } catch {
      return false;
    }
  });
}
