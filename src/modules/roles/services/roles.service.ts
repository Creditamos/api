import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Role } from '../../auth/entities/role.entity';
import { RoleScope } from '../../auth/entities/role-scope.entity';
import { Scope } from '../../auth/entities/scope.entity';
import { UserRole } from '../../auth/entities/user-role.entity';
import type { CreateRoleDto, UpdateRoleDto } from '../dto/role.dto';
import {
  type RoleResponse,
  type ScopeResponse,
  toRoleResponse,
  toScopeResponse,
} from '../dto/role-response.dto';

const PROTECTED_ROLE: ReadonlySet<string> = new Set(['SUPER_ADMIN']);

@Injectable()
export class RolesService {
  public constructor(
    @InjectRepository(Role) private readonly roleRepo: EntityRepository<Role>,
    @InjectRepository(RoleScope) private readonly roleScopeRepo: EntityRepository<RoleScope>,
    @InjectRepository(Scope) private readonly scopeRepo: EntityRepository<Scope>,
    @InjectRepository(UserRole) private readonly userRoleRepo: EntityRepository<UserRole>,
    private readonly em: EntityManager,
  ) {}

  public async findAll(): Promise<RoleResponse[]> {
    const roles = await this.roleRepo.find({}, { orderBy: { name: 'ASC' } });
    return this.toResponseList(roles);
  }

  public async findOne(id: string): Promise<RoleResponse | null> {
    const role = await this.roleRepo.findOne({ id });
    if (!role) return null;
    return this.toResponse(role);
  }

  public async create(data: CreateRoleDto): Promise<RoleResponse> {
    await this.assertUniqueName(data.name);

    const role = Role.create({
      name: data.name.trim(),
      description: data.description?.trim() || undefined,
    });

    this.em.persist(role);

    if (data.scope_ids && data.scope_ids.length > 0) {
      await this.replaceScopes(role, data.scope_ids);
    }

    await this.em.flush();
    return this.toResponse(role);
  }

  public async update(id: string, data: UpdateRoleDto): Promise<RoleResponse | null> {
    const role = await this.roleRepo.findOne({ id });
    if (!role) return null;

    this.assertNotProtected(role);

    if (data.name !== undefined && data.name !== role.name) {
      await this.assertUniqueName(data.name, role.id);
      role.name = data.name.trim();
    }
    if (data.description !== undefined) {
      role.description = data.description.trim() || undefined;
    }
    if (data.is_active !== undefined) {
      role.isActive = data.is_active;
    }
    if (data.scope_ids !== undefined) {
      await this.replaceScopes(role, data.scope_ids);
    }

    await this.em.flush();
    return this.toResponse(role);
  }

  public async deactivate(id: string): Promise<boolean> {
    const role = await this.roleRepo.findOne({ id });
    if (!role) return false;
    this.assertNotProtected(role);
    role.isActive = false;
    await this.em.flush();
    return true;
  }

  public async listScopes(): Promise<ScopeResponse[]> {
    const scopes = await this.scopeRepo.find({}, { orderBy: { name: 'ASC' } });
    return scopes.map(toScopeResponse);
  }

  private async toResponseList(roles: Role[]): Promise<RoleResponse[]> {
    return Promise.all(roles.map((role) => this.toResponse(role)));
  }

  private async toResponse(role: Role): Promise<RoleResponse> {
    const scopes = await this.loadScopes(role);
    const userCount = await this.userRoleRepo.count({ role });
    return toRoleResponse(role, scopes, userCount);
  }

  private async loadScopes(role: Role): Promise<Scope[]> {
    const roleScopes = await this.roleScopeRepo.find(
      { role },
      { populate: ['scope'], orderBy: { scope: { name: 'ASC' } } },
    );
    return roleScopes.map((roleScope) => roleScope.scope).filter((s): s is Scope => s != null);
  }

  /**
   * Troca as permissões do perfil pelas informadas, mexendo só no que mudou.
   * F34 (PROD-02): remover todas e recriar na mesma gravação dava 409, porque
   * o ORM insere antes de apagar e a regra perfil + permissão é única.
   */
  private async replaceScopes(role: Role, scopeIds: string[]): Promise<void> {
    const wanted: string[] = [...new Set(scopeIds)];
    const scopes = wanted.length ? await this.scopeRepo.find({ id: { $in: wanted } }) : [];
    if (scopes.length !== wanted.length) {
      const resolved = new Set(scopes.map((scope) => scope.id));
      const missing = wanted.filter((id) => !resolved.has(id));
      throw new BadRequestException(`Scopes not found: ${missing.join(', ')}`);
    }

    const existing = await this.roleScopeRepo.find({ role });
    const keep = new Set(wanted);
    const current = new Set<string>();
    for (const roleScope of existing) {
      current.add(roleScope.scope.id);
      if (!keep.has(roleScope.scope.id)) this.em.remove(roleScope);
    }
    for (const scope of scopes) {
      if (!current.has(scope.id)) this.em.persist(RoleScope.create(role, scope));
    }
  }

  private async assertUniqueName(name: string, exceptId?: string): Promise<void> {
    const normalized = name.trim();
    // P53: "admin" e "ADMIN" são o mesmo perfil.
    const existing = await this.roleRepo.findOne({
      name: { $ilike: normalized.replace(/[\\%_]/g, '\\$&') },
      ...(exceptId ? { id: { $ne: exceptId } } : {}),
    });
    if (existing) {
      throw new ConflictException(`Role name already in use: ${normalized}`);
    }
    if (PROTECTED_ROLE.has(normalized)) {
      throw new ForbiddenException(`Role name is protected: ${normalized}`);
    }
  }

  private assertNotProtected(role: Role): void {
    if (PROTECTED_ROLE.has(role.name)) {
      throw new ForbiddenException(
        `Role is protected: ${role.name} — scopes and status cannot be changed`,
      );
    }
  }
}
