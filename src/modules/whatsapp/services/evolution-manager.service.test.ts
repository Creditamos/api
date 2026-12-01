import { afterEach, beforeAll, describe, expect, it, spyOn } from 'bun:test';
import axios, { AxiosError } from 'axios';
import { EvolutionManagerService } from './evolution-manager.service';

beforeAll(() => {
  process.env.EVOLUTION_API_URL ??= 'http://evolution.test';
  process.env.EVOLUTION_API_TOKEN ??= 'token';
  process.env.EVOLUTION_INSTANCE ??= 'creditamos';
  process.env.EVOLUTION_WEBHOOK_SECRET ??= 'secret';
});

// As variáveis de ambiente são lidas ao instanciar (campos da classe), não no import.
async function makeService(): Promise<EvolutionManagerService> {
  return new EvolutionManagerService();
}

describe('EvolutionManagerService.isInstanceConnected', () => {
  afterEach(() => {
    // restaura os spies criados em cada teste
    (axios.get as unknown as { mockRestore?: () => void }).mockRestore?.();
  });

  it('retorna false quando a Evolution API está fora do ar (sem resposta)', async () => {
    const service = await makeService();
    spyOn(axios, 'get').mockRejectedValue(
      new AxiosError('connect ECONNREFUSED', 'ECONNREFUSED'),
    );

    expect(await service.isInstanceConnected()).toBe(false);
  });

  it('retorna true quando a instância está aberta', async () => {
    const service = await makeService();
    spyOn(axios, 'get').mockResolvedValue({ data: { instance: { state: 'open' } } });

    expect(await service.isInstanceConnected()).toBe(true);
  });

  it('continua lançando erros com resposta diferente de 404', async () => {
    const service = await makeService();
    const error = new AxiosError('boom', 'ERR_BAD_RESPONSE');
    error.response = { status: 500 } as AxiosError['response'];
    spyOn(axios, 'get').mockRejectedValue(error);

    await expect(service.isInstanceConnected()).rejects.toBe(error);
  });
});
