import { describe, expect, it } from 'bun:test';
import { CnpjLookupService } from './cnpj-lookup.service';

function service(respond: (url: string) => Response | Promise<Response>): {
  lookup: CnpjLookupService;
  urls: string[];
} {
  const urls: string[] = [];
  const lookup = new CnpjLookupService(async (url: string) => {
    urls.push(url);
    return respond(url);
  }, 'https://receita.test/cnpj/');
  return { lookup, urls };
}

describe('CnpjLookupService (F28)', () => {
  it('returns the company name and queries only the digits', async () => {
    const { lookup, urls } = service(() =>
      Response.json({ cnpj: '47370686000176', razao_social: ' 360 RESOLVE LTDA ' }),
    );

    expect(await lookup.lookup('47.370.686/0001-76')).toEqual({
      status: 'found',
      name: '360 RESOLVE LTDA',
    });
    expect(urls).toEqual(['https://receita.test/cnpj/47370686000176']);
  });

  it('treats 404 and 400 as a CNPJ that does not exist', async () => {
    expect(await service(() => new Response(null, { status: 404 })).lookup.lookup('1')).toEqual({
      status: 'not-found',
    });
    expect(await service(() => new Response(null, { status: 400 })).lookup.lookup('1')).toEqual({
      status: 'not-found',
    });
  });

  it('treats errors, limits and odd answers as unavailable', async () => {
    const down = service(() => {
      throw new Error('ECONNREFUSED');
    });
    expect(await down.lookup.lookup('1')).toEqual({ status: 'unavailable' });
    expect(await service(() => new Response(null, { status: 429 })).lookup.lookup('1')).toEqual({
      status: 'unavailable',
    });
    expect(await service(() => new Response(null, { status: 503 })).lookup.lookup('1')).toEqual({
      status: 'unavailable',
    });
    expect(await service(() => Response.json({ cnpj: '1' })).lookup.lookup('1')).toEqual({
      status: 'unavailable',
    });
  });
});
