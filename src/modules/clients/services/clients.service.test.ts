import { describe, expect, it } from 'bun:test';
import type { EntityRepository } from '@mikro-orm/core';
import type { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException } from '@nestjs/common';
import { Client } from '../entities/client.entity';
import { ClientsService } from './clients.service';

const REFERENCES: Record<string, Client> = {
  'hq-00000000-0000-0000-0000-000000000001': Client.create({
    code: '1',
    personType: 'CORPORATE',
    documentNumber: '11222333000181',
    name: 'Alfa Comércio LTDA',
  }),
  'agent-00000000-0000-0000-0000-000000000002': Client.create({
    code: '2',
    personType: 'INDIVIDUAL',
    documentNumber: '52998224725',
    name: 'Agente Master',
  }),
};

const TARGET_PROPS: Parameters<typeof Client.create>[0] = {
  code: '3',
  personType: 'INDIVIDUAL',
  documentNumber: '09531702098',
  name: 'João da Silva',
};

function emMock(): EntityManager {
  const em = {
    persist: () => ({ flush: async () => {} }),
    remove: () => ({ flush: async () => {} }),
    getConnection: () => ({
      execute: async () => [{ max: null }],
    }),
  } as unknown as EntityManager;
  return em;
}

function repoMock<T extends object>(
  targetClient?: T,
  references: Record<string, T> = {},
): EntityRepository<T> {
  return {
    findOne: async (where: { id?: string }) => {
      if (targetClient && where.id === (targetClient as unknown as { id: string }).id) {
        return targetClient;
      }
      return (where.id ? references[where.id as string] : null) ?? null;
    },
    populate: async () => {},
  } as unknown as EntityRepository<T>;
}

function buildService(targetClient?: Client): ClientsService {
  const clientRepo = repoMock<Client>(targetClient, REFERENCES);

  return new ClientsService(clientRepo, repoMock(), repoMock(), repoMock(), repoMock(), emMock());
}

const BASE_DATA = {
  person_type: 'INDIVIDUAL',
  document_number: '09531702098',
  name: 'João da Silva',
};

describe('ClientsService references', () => {
  it('rejects create with a non-existent headquarters_id', async () => {
    const service = buildService();

    await expect(service.create({ ...BASE_DATA, headquarters_id: 'missing-hq' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects create with a non-existent master_agent_id', async () => {
    const service = buildService();

    await expect(
      service.create({ ...BASE_DATA, master_agent_id: 'missing-agent' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects create with a non-existent class_id', async () => {
    const scoped = new ClientsService(
      repoMock<Client>(),
      repoMock(),
      repoMock(),
      repoMock(),
      repoMock(),
      emMock(),
    );

    await expect(scoped.create({ ...BASE_DATA, class_id: 'missing-class' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('accepts create with existing references', async () => {
    const service = buildService();

    await expect(
      service.create({
        ...BASE_DATA,
        headquarters_id: 'hq-00000000-0000-0000-0000-000000000001',
        master_agent_id: 'agent-00000000-0000-0000-0000-000000000002',
      }),
    ).resolves.toBeDefined();
  });

  it('rejects update with a non-existent headquarters_id', async () => {
    const target: Client = Client.create(TARGET_PROPS);
    const service = buildService(target);

    await expect(service.update(target.id, { headquarters_id: 'missing-hq' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('accepts update with an existing headquarters_id', async () => {
    const target: Client = Client.create(TARGET_PROPS);
    const service = buildService(target);

    await expect(
      service.update(target.id, {
        headquarters_id: 'hq-00000000-0000-0000-0000-000000000001',
      }),
    ).resolves.toBeDefined();
  });

  it('rejects update with a non-existent master_agent_id', async () => {
    const target: Client = Client.create(TARGET_PROPS);
    const service = buildService(target);

    await expect(service.update(target.id, { master_agent_id: 'missing-agent' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('accepts update with an existing master_agent_id and supports unlinking', async () => {
    const target: Client = Client.create(TARGET_PROPS);
    const service = buildService(target);

    const updated = await service.update(target.id, {
      master_agent_id: 'agent-00000000-0000-0000-0000-000000000002',
    });
    expect(updated).toBeDefined();
    expect(target.masterAgent).toBeDefined();

    await service.update(target.id, { master_agent_id: '' });
    expect(target.masterAgent).toBeUndefined();
  });
});

describe('ClientsService.searchClients (P32, P38)', () => {
  function serviceCapturing(results: Client[][] = [], partnerCount = 0) {
    const calls: Array<{ where: Record<string, unknown>; options: Record<string, unknown> }> = [];
    const alfa = Client.create({
      code: '1',
      personType: 'CORPORATE',
      documentNumber: '11222333000181',
      name: 'Alfa Comércio LTDA',
    });
    const repo = {
      find: async (where: Record<string, unknown>, options: Record<string, unknown>) => {
        calls.push({ where, options });
        return results[calls.length - 1] ?? [alfa];
      },
      count: async () => partnerCount,
    } as unknown as EntityRepository<Client>;
    const service = new ClientsService(
      repo,
      repoMock(),
      repoMock(),
      repoMock(),
      repoMock(),
      emMock(),
    );
    return { service, calls };
  }

  it('empresas: só PJ ativas, sem filtro de texto quando a busca está vazia', async () => {
    const { service, calls } = serviceCapturing();
    const result = await service.searchClients({ personType: 'CORPORATE' });

    expect(calls[0].where).toEqual({ $and: [{ isActive: true }, { personType: 'CORPORATE' }] });
    expect(calls[0].options.limit).toBe(20);
    expect(result).toEqual([
      {
        id: expect.any(String),
        code: '1',
        name: 'Alfa Comércio LTDA',
        personType: 'CORPORATE',
        documentNumber: '11222333000181',
        subclassName: null,
      },
    ]);
  });

  it('busca por nome, código e dígitos do documento (com ou sem máscara)', async () => {
    const { service, calls } = serviceCapturing();
    await service.searchClients({ query: '11.222' });

    expect(calls[0].where).toEqual({
      $and: [
        { isActive: true },
        {
          $or: [
            { name: { $ilike: '%11.222%' } },
            { code: { $ilike: '11.222%' } },
            { documentNumber: { $like: '%11222%' } },
          ],
        },
      ],
    });
  });

  it('escapa curingas do LIKE e limita a 20 resultados', async () => {
    const { service, calls } = serviceCapturing();
    await service.searchClients({ query: '50%_off', limit: 500 });

    const and = calls[0].where.$and as Array<Record<string, unknown>>;
    expect(and[1].$or).toContainEqual({ name: { $ilike: '%50\\%\\_off%' } });
    expect(calls[0].options.limit).toBe(20);
  });

  it('não devolve o CPF de pessoa física e exclui o próprio cliente', async () => {
    const pf = Client.create({
      code: '7',
      personType: 'INDIVIDUAL',
      documentNumber: '52998224725',
      name: 'Agente Master',
    });
    const { service, calls } = serviceCapturing([[pf]]);
    const [option] = await service.searchClients({ excludeId: 'abc' });

    expect(option.documentNumber).toBeNull();
    expect((calls[0].where.$and as unknown[])[1]).toEqual({ id: { $ne: 'abc' } });
  });

  it('representantes: sem parceiros cadastrados, busca entre todos os clientes', async () => {
    const { service, calls } = serviceCapturing([[], []], 0);
    await service.searchClients({ partnersOnly: true });

    expect(calls).toHaveLength(2);
    expect(JSON.stringify(calls[0].where)).toContain('1.10');
    expect(JSON.stringify(calls[1].where)).not.toContain('1.10');
  });

  it('representantes: com parceiros cadastrados, não amplia a busca', async () => {
    const { service, calls } = serviceCapturing([[]], 3);
    const result = await service.searchClients({ query: 'zzz', partnersOnly: true });

    expect(calls).toHaveLength(1);
    expect(result).toEqual([]);
  });
});
