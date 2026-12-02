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

describe('ClientsService.searchCompanies (P32)', () => {
  function serviceCapturing() {
    const calls: Array<{ where: Record<string, unknown>; options: Record<string, unknown> }> = [];
    const repo = {
      find: async (where: Record<string, unknown>, options: Record<string, unknown>) => {
        calls.push({ where, options });
        return [
          Client.create({
            code: '1',
            personType: 'CORPORATE',
            documentNumber: '11222333000181',
            name: 'Alfa Comércio LTDA',
          }),
        ];
      },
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

  it('só PJ ativas, sem filtro de texto quando a busca está vazia', async () => {
    const { service, calls } = serviceCapturing();
    const result = await service.searchCompanies('');

    expect(calls[0].where).toEqual({ personType: 'CORPORATE', isActive: true });
    expect(calls[0].options.limit).toBe(20);
    expect(result).toEqual([
      { id: expect.any(String), name: 'Alfa Comércio LTDA', documentNumber: '11222333000181' },
    ]);
  });

  it('busca por nome e pelos dígitos do CNPJ (com ou sem máscara)', async () => {
    const { service, calls } = serviceCapturing();
    await service.searchCompanies('11.222');

    expect(calls[0].where.$or).toEqual([
      { name: { $ilike: '%11.222%' } },
      { documentNumber: { $like: '%11222%' } },
    ]);
  });

  it('escapa curingas do LIKE e limita a 20 resultados', async () => {
    const { service, calls } = serviceCapturing();
    await service.searchCompanies('50%_off', 500);

    expect(calls[0].where.$or).toEqual([
      { name: { $ilike: '%50\\%\\_off%' } },
      { documentNumber: { $like: '%50%' } },
    ]);
    expect(calls[0].options.limit).toBe(20);
  });
});
