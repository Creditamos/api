export function isSameSite(origin: URL, allowed: URL): boolean {
  return origin.protocol === allowed.protocol && origin.hostname === allowed.hostname;
}
