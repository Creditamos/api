import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import type { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { Client } from './client.entity';

@Injectable()
export class ClientsService {
  public constructor(
    @InjectRepository(Client) private readonly repo: EntityRepository<Client>,
    private readonly em: EntityManager,
  ) {}

  public async findAll(): Promise<Client[]> {
    return this.repo.find({ isActive: true });
  }

  public async findByDocument(documentNumber: string): Promise<Client | null> {
    return this.repo.findOne({ documentNumber, isActive: true });
  }

  public async findOne(id: string): Promise<Client | null> {
    return this.repo.findOne({ id });
  }

  public async create(data: {
    headquarters_id?: string;
    master_agent_id?: string;
    category: string;
    subcategory?: string;
    person_type: string;
    document_number: string;
    name: string;
    phone?: string;
  }): Promise<Client> {
    const client = Client.create({
      category: data.category,
      subcategory: data.subcategory,
      personType: data.person_type,
      documentNumber: data.document_number,
      name: data.name,
      phone: data.phone,
    });

    if (data.headquarters_id) {
      const hq = await this.repo.findOne({ id: data.headquarters_id });
      if (hq) client.headquarters = hq;
    }

    if (data.master_agent_id) {
      const agent = await this.repo.findOne({ id: data.master_agent_id });
      if (agent) client.masterAgent = agent;
    }

    await this.em.persist(client).flush();
    return client;
  }

  public async update(
    id: string,
    data: Partial<{
      headquarters_id: string;
      master_agent_id: string;
      category: string;
      subcategory: string;
      person_type: string;
      document_number: string;
      name: string;
      phone: string;
      is_active: boolean;
    }>,
  ): Promise<Client | null> {
    const client = await this.repo.findOne({ id });
    if (!client) return null;

    if (data.category !== undefined) client.category = data.category;
    if (data.subcategory !== undefined) client.subcategory = data.subcategory;
    if (data.person_type !== undefined) client.personType = data.person_type;
    if (data.document_number !== undefined) client.documentNumber = data.document_number;
    if (data.name !== undefined) client.name = data.name;
    if (data.phone !== undefined) client.phone = data.phone;
    if (data.is_active !== undefined) client.isActive = data.is_active;

    if (data.headquarters_id) {
      const hq = await this.repo.findOne({ id: data.headquarters_id });
      if (hq) client.headquarters = hq;
    }

    if (data.master_agent_id) {
      const agent = await this.repo.findOne({ id: data.master_agent_id });
      if (agent) client.masterAgent = agent;
    }

    await this.em.persist(client).flush();
    return client;
  }

  public async deactivate(id: string): Promise<boolean> {
    const client = await this.repo.findOne({ id });
    if (!client) return false;
    client.isActive = false;
    await this.em.persist(client).flush();
    return true;
  }

  public async getNetwork(): Promise<
    {
      client_id: string;
      client_name: string;
      document_number: string;
      category: string;
      subcategory: string | null;
      headquarters_name: string | null;
      master_agent_name: string | null;
    }[]
  > {
    const clients = await this.repo.find(
      { isActive: true },
      { populate: ['headquarters', 'masterAgent'] },
    );
    return clients.map((c) => ({
      client_id: c.id,
      client_name: c.name,
      document_number: c.documentNumber,
      category: c.category,
      subcategory: c.subcategory ?? null,
      headquarters_name: c.headquarters?.name ?? null,
      master_agent_name: c.masterAgent?.name ?? null,
    }));
  }
}
