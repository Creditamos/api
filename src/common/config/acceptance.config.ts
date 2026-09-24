export interface AcceptanceConfig {
  baseUrl: string;
}

export function loadAcceptanceConfig(): AcceptanceConfig {
  const baseUrl: string = (process.env.ACCEPTANCE_BASE_URL ?? 'https://creditamos.com.br')
    .trim()
    .replace(/\/+$/, '');
  return { baseUrl };
}

export function acceptanceUrl(token: string): string {
  return `${loadAcceptanceConfig().baseUrl}/aceite/${encodeURIComponent(token)}`;
}
