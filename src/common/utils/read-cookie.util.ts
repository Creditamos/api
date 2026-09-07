/**
 * Lê um cookie do header `cookie` sem depender de cookie-parser.
 */
export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) {
    return undefined;
  }

  for (const part of header.split(';')) {
    const separator: number = part.indexOf('=');

    if (separator === -1) {
      continue;
    }

    const key: string = part.slice(0, separator).trim();

    if (key === name) {
      try {
        return decodeURIComponent(part.slice(separator + 1).trim());
      } catch {
        return part.slice(separator + 1).trim();
      }
    }
  }

  return undefined;
}
