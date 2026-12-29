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

/** F08: página onde o parceiro assina o termo de cada indicação. */
export function partnerAcceptanceUrl(token: string): string {
  return `${loadAcceptanceConfig().baseUrl}/aceite-parceiro/${encodeURIComponent(token)}`;
}

/** F21: página onde o operador confirma o termo de cada proposta que assume. */
export function operatorAcceptanceUrl(token: string): string {
  return `${loadAcceptanceConfig().baseUrl}/aceite-operador/${encodeURIComponent(token)}`;
}

/** F30/F31: página pública do convite para novos parceiros. */
export function inviteUrl(token: string): string {
  return `${loadAcceptanceConfig().baseUrl}/convite/${encodeURIComponent(token)}`;
}

/** F60: Link 2, onde o contato aprovado termina o cadastro de parceiro. */
export function registrationUrl(token: string): string {
  return `${loadAcceptanceConfig().baseUrl}/cadastro/${encodeURIComponent(token)}`;
}
