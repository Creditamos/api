import { describe, expect, it } from 'bun:test';
import type { EntityRepository } from '@mikro-orm/core';
import type { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException } from '@nestjs/common';
import { Client } from './client.entity';
import { ClientsService } from './clients.service';

const REFERENCES: Record<string, Client> = {
  'hq-00000000-0000-0000-0000-000000000001': Client.create({
    category: 'HEADQUARTERS',
    personType: 'PJ',
    documentNumber: '11222333000181',
    name: 'Alfa Comércio LTDA',
  }),
  'agent-00000000-0000-0000-0000-000000000002': Client.create({
    category: 'MASTER_AGENT',
    personType: 'PF',
    documentNumber: '52998224725',
    name: 'Agente Master',
  }),
};

const TARGET_PROPS = {
  category: 'EMPLOYEE',
  personType: 'PF',
  documentNumber: '09531702098',
  name: 'João da Silva',
};

function buildService(targetClient?: Client): ClientsService {
  const em: EntityManager = {
    persist: () => ({ flush: async () => {} }),
    remove: () => ({ flush: async () => {} }),
  } as unknown as EntityManager;

  const repo: EntityRepository<Client> = {
    findOne: async (where: { id: string }) => {
      if (targetClient && where.id === targetClient.id) return targetClient;
      return REFERENCES[where.id] ?? null;
    },
  } as unknown as EntityRepository<Client>;

  return new ClientsService(repo, em);
}

const BASE_DATA = {
  category: 'EMPLOYEE',
  person_type: 'PF',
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
});
