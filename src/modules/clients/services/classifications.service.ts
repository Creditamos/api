import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { CreateClassificationDto, UpdateClassificationDto } from '../dto/classification.dto';
import {
  type ClientClassResponse,
  type ClientGroupResponse,
  type ClientSubclassResponse,
  type ClientSubgroupResponse,
} from '../dto/client-classification-response.dto';
import { Client } from '../entities/client.entity';
import { ClientClass, type ClientPersonType } from '../entities/client-class.entity';
import { ClientGroup } from '../entities/client-group.entity';
import { ClientSubclass } from '../entities/client-subclass.entity';
import { ClientSubgroup } from '../entities/client-subgroup.entity';

const DEFAULT_PERSON_TYPES: ClientPersonType[] = ['INDIVIDUAL', 'CORPORATE'];

@Injectable()
export class ClassificationsService {
  public constructor(
    @InjectRepository(ClientClass) private readonly classRepo: EntityRepository<ClientClass>,
    @InjectRepository(ClientSubclass)
    private readonly subclassRepo: EntityRepository<ClientSubclass>,
    @InjectRepository(ClientGroup) private readonly groupRepo: EntityRepository<ClientGroup>,
    @InjectRepository(ClientSubgroup)
    private readonly subgroupRepo: EntityRepository<ClientSubgroup>,
    private readonly em: EntityManager,
  ) {}

  public async createClass(data: CreateClassificationDto): Promise<ClientClassResponse> {
    await this.assertUniqueCode(this.classRepo, data.code, 'Client class');
    const clientClass = ClientClass.create({
      code: data.code.trim(),
      name: data.name.trim(),
      allowedPersonTypes: data.allowed_person_types ?? DEFAULT_PERSON_TYPES,
    });

    await this.em.persist(clientClass).flush();
    return {
      id: clientClass.id,
      code: clientClass.code,
      name: clientClass.name,
      allowedPersonTypes: [...clientClass.allowedPersonTypes],
      subclasses: [],
    };
  }

  public async updateClass(
    id: string,
    data: UpdateClassificationDto,
  ): Promise<ClientClassResponse | null> {
    const clientClass = await this.classRepo.findOne({ id }, { populate: ['subclasses'] });
    if (!clientClass) return null;

    if (data.code !== undefined) {
      if (data.code !== clientClass.code) {
        await this.assertUniqueCode(this.classRepo, data.code, 'Client class');
        clientClass.code = data.code.trim();
      }
    }
    if (data.name !== undefined) clientClass.name = data.name.trim();
    if (data.allowed_person_types !== undefined) {
      clientClass.allowedPersonTypes = data.allowed_person_types;
    }
    if (data.is_active !== undefined) clientClass.isActive = data.is_active;

    await this.em.flush();
    return {
      id: clientClass.id,
      code: clientClass.code,
      name: clientClass.name,
      allowedPersonTypes: [...clientClass.allowedPersonTypes],
      subclasses: clientClass.subclasses
        .getItems()
        .filter((subclass) => subclass.isActive)
        .map(toSubclassResponse),
    };
  }

  public async deactivateClass(id: string): Promise<boolean> {
    await this.assertNotInUse({ class: id }, 'a classe');
    return this.softDeactivate(this.classRepo, id);
  }

  public async createSubclass(
    classId: string,
    data: CreateClassificationDto,
  ): Promise<ClientSubclassResponse> {
    const clientClass = await this.classRepo.findOne({ id: classId, isActive: true });
    if (!clientClass) {
      throw new BadRequestException(`Client class not found: ${classId}`);
    }
    await this.assertUniqueCode(this.subclassRepo, data.code, 'Client subclass');

    const subclass = ClientSubclass.create({
      class: clientClass,
      code: data.code.trim(),
      name: data.name.trim(),
      allowedPersonTypes: data.allowed_person_types ?? DEFAULT_PERSON_TYPES,
    });

    await this.em.persist(subclass).flush();
    return toSubclassResponse(subclass);
  }

  public async updateSubclass(
    id: string,
    data: UpdateClassificationDto,
  ): Promise<ClientSubclassResponse | null> {
    const subclass = await this.subclassRepo.findOne({ id });
    if (!subclass) return null;

    if (data.code !== undefined) {
      if (data.code !== subclass.code) {
        await this.assertUniqueCode(this.subclassRepo, data.code, 'Client subclass');
        subclass.code = data.code.trim();
      }
    }
    if (data.name !== undefined) subclass.name = data.name.trim();
    if (data.allowed_person_types !== undefined) {
      subclass.allowedPersonTypes = data.allowed_person_types;
    }
    if (data.is_active !== undefined) subclass.isActive = data.is_active;

    await this.em.flush();
    return toSubclassResponse(subclass);
  }

  public async deactivateSubclass(id: string): Promise<boolean> {
    await this.assertNotInUse({ subclass: id }, 'a subclasse');
    return this.softDeactivate(this.subclassRepo, id);
  }

  public async createGroup(data: CreateClassificationDto): Promise<ClientGroupResponse> {
    await this.assertUniqueCode(this.groupRepo, data.code, 'Client group');
    const group = ClientGroup.create({
      code: data.code.trim(),
      name: data.name.trim(),
    });

    await this.em.persist(group).flush();
    return toGroupResponse(group, []);
  }

  public async updateGroup(
    id: string,
    data: UpdateClassificationDto,
  ): Promise<ClientGroupResponse | null> {
    const group = await this.groupRepo.findOne({ id }, { populate: ['subgroups'] });
    if (!group) return null;

    if (data.code !== undefined) {
      if (data.code !== group.code) {
        await this.assertUniqueCode(this.groupRepo, data.code, 'Client group');
        group.code = data.code.trim();
      }
    }
    if (data.name !== undefined) group.name = data.name.trim();
    if (data.is_active !== undefined) group.isActive = data.is_active;

    await this.em.flush();
    return toGroupResponse(
      group,
      group.subgroups.getItems().filter((subgroup) => subgroup.isActive),
    );
  }

  public async deactivateGroup(id: string): Promise<boolean> {
    await this.assertNotInUse({ group: id }, 'o grupo');
    return this.softDeactivate(this.groupRepo, id);
  }

  public async createSubgroup(
    groupId: string,
    data: CreateClassificationDto,
  ): Promise<ClientSubgroupResponse> {
    const group = await this.groupRepo.findOne({ id: groupId, isActive: true });
    if (!group) {
      throw new BadRequestException(`Client group not found: ${groupId}`);
    }
    await this.assertUniqueCode(this.subgroupRepo, data.code, 'Client subgroup');

    const subgroup = ClientSubgroup.create({
      group,
      code: data.code.trim(),
      name: data.name.trim(),
    });

    await this.em.persist(subgroup).flush();
    return toSubgroupResponse(subgroup);
  }

  public async updateSubgroup(
    id: string,
    data: UpdateClassificationDto,
  ): Promise<ClientSubgroupResponse | null> {
    const subgroup = await this.subgroupRepo.findOne({ id });
    if (!subgroup) return null;

    if (data.code !== undefined) {
      if (data.code !== subgroup.code) {
        await this.assertUniqueCode(this.subgroupRepo, data.code, 'Client subgroup');
        subgroup.code = data.code.trim();
      }
    }
    if (data.name !== undefined) subgroup.name = data.name.trim();
    if (data.is_active !== undefined) subgroup.isActive = data.is_active;

    await this.em.flush();
    return toSubgroupResponse(subgroup);
  }

  public async deactivateSubgroup(id: string): Promise<boolean> {
    await this.assertNotInUse({ subgroup: id }, 'o subgrupo');
    return this.softDeactivate(this.subgroupRepo, id);
  }

  private async assertUniqueCode<T extends { code: string }>(
    repo: EntityRepository<T>,
    code: string,
    label: string,
  ): Promise<void> {
    const normalized = code.trim();
    const findOne = repo.findOne.bind(repo) as (where: { code: string }) => Promise<T | null>;
    const existing = await findOne({ code: normalized });
    if (existing) {
      throw new ConflictException(`${label} code already in use: ${normalized}`);
    }
  }

  /**
   * P50: não desativar classificação que ainda tem clientes ativos — eles
   * ficariam presos a ela. A equipe move os clientes antes.
   */
  private async assertNotInUse(where: Record<string, string>, label: string): Promise<void> {
    const count: number = await this.em.count(Client, { ...where, isActive: true });
    if (count > 0) {
      throw new ConflictException(
        `Não é possível excluir ${label}: ${count} ${count === 1 ? 'cliente ativo está' : 'clientes ativos estão'} nela. Mova ${count === 1 ? 'o cliente' : 'os clientes'} para outra classificação antes.`,
      );
    }
  }

  private async softDeactivate<T extends { id: string; isActive: boolean }>(
    repo: EntityRepository<T>,
    id: string,
  ): Promise<boolean> {
    const findOne = repo.findOne.bind(repo) as (where: { id: string }) => Promise<T | null>;
    const entity = await findOne({ id });
    if (!entity) return false;
    entity.isActive = false;
    await this.em.flush();
    return true;
  }
}

function toSubclassResponse(subclass: ClientSubclass): ClientSubclassResponse {
  return {
    id: subclass.id,
    code: subclass.code,
    name: subclass.name,
    allowedPersonTypes: [...subclass.allowedPersonTypes],
  };
}

function toSubgroupResponse(subgroup: ClientSubgroup): ClientSubgroupResponse {
  return {
    id: subgroup.id,
    code: subgroup.code,
    name: subgroup.name,
  };
}

function toGroupResponse(group: ClientGroup, subgroups: ClientSubgroup[]): ClientGroupResponse {
  return {
    id: group.id,
    code: group.code,
    name: group.name,
    subgroups: subgroups.map(toSubgroupResponse),
  };
}
