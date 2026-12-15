import { Injectable, Logger } from '@nestjs/common';

export type CnpjLookupResult =
  | { status: 'found'; name: string }
  | { status: 'not-found' }
  | { status: 'unavailable' };

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

const DEFAULT_URL: string = 'https://brasilapi.com.br/api/cnpj/v1/';
const TIMEOUT_MS: number = 5000;

/**
 * F28: razão social pelo CNPJ, nos dados públicos da Receita (BrasilAPI).
 *
 * - `found`: o CNPJ existe; o bot mostra a razão social para o parceiro confirmar;
 * - `not-found`: a Receita não conhece o CNPJ; o bot pede de novo;
 * - `unavailable`: a consulta falhou (fora do ar, lenta ou limite de uso); o bot
 *   segue sem a razão social, que fica para o operador.
 */
@Injectable()
export class CnpjLookupService {
  private readonly logger: Logger = new Logger(CnpjLookupService.name);

  public constructor(
    private readonly fetcher: FetchLike = (url, init) => fetch(url, init),
    private readonly baseUrl: string = process.env.CNPJ_LOOKUP_URL || DEFAULT_URL,
  ) {}

  public async lookup(cnpj: string): Promise<CnpjLookupResult> {
    const digits: string = cnpj.replace(/\D/g, '');
    let response: Response;
    try {
      response = await this.fetcher(`${this.baseUrl}${digits}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error: unknown) {
      this.logger.warn(`Consulta de CNPJ falhou: ${(error as Error).message}`);
      return { status: 'unavailable' };
    }

    if (response.status === 404 || response.status === 400) {
      return { status: 'not-found' };
    }
    if (!response.ok) {
      this.logger.warn(`Consulta de CNPJ respondeu ${response.status}`);
      return { status: 'unavailable' };
    }

    const body: unknown = await response.json().catch(() => null);
    const name: unknown =
      body && typeof body === 'object' ? (body as { razao_social?: unknown }).razao_social : null;
    if (typeof name !== 'string' || name.trim() === '') {
      return { status: 'unavailable' };
    }
    return { status: 'found', name: name.trim() };
  }
}
