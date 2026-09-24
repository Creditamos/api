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
import { User } from '../../auth/entities/user.entity';
import { UserRole } from '../../auth/entities/user-role.entity';
import type { CreateUserDto, UpdateUserDto } from '../dto/user.dto';
import { toUserResponse, toUserResponseList, type UserResponse } from '../dto/user-response.dto';

const USER_POPULATE: ('userRoles' | 'userRoles.role')[] = ['userRoles', 'userRoles.role'];

@Injectable()
export class UsersService {
  public constructor(
    @InjectRepository(User) private readonly repo: EntityRepository<User>,
    @InjectRepository(Role) private readonly roleRepo: EntityRepository<Role>,
    private readonly em: EntityManager,
  ) {}

  public async findAll(): Promise<UserResponse[]> {
    const users = await this.repo.find({}, { populate: USER_POPULATE, orderBy: { name: 'ASC' } });
    return toUserResponseList(users);
  }

  public async findOne(id: string): Promise<UserResponse | null> {
    const user = await this.repo.findOne({ id }, { populate: USER_POPULATE });
    return user ? toUserResponse(user) : null;
  }

  public async create(data: CreateUserDto): Promise<UserResponse> {
    await this.assertUniqueEmail(data.email);

    const user = User.create({
      name: data.name.trim(),
      email: data.email,
      passwordHash: await Bun.password.hash(data.password, { algorithm: 'argon2id' }),
    });

    this.em.persist(user);

    if (data.role_ids && data.role_ids.length > 0) {
      await this.attachRoles(user, data.role_ids);
    }

    await this.em.flush();
    await this.repo.populate(user, USER_POPULATE);
    return toUserResponse(user);
  }

  public async update(
    id: string,
    data: UpdateUserDto,
    requestingUserId?: string,
  ): Promise<UserResponse | null> {
    const user = await this.repo.findOne({ id }, { populate: USER_POPULATE });
    if (!user) return null;

    if (data.name !== undefined) user.name = data.name.trim();

    if (data.email !== undefined && data.email !== user.email) {
      await this.assertUniqueEmail(data.email);
      user.email = data.email;
    }

    if (data.password !== undefined) {
      user.passwordHash = await Bun.password.hash(data.password, { algorithm: 'argon2id' });
    }

    if (data.is_active !== undefined) {
      if (!data.is_active && this.isSelf(user.id, requestingUserId)) {
        throw new ForbiddenException('You cannot deactivate your own account');
      }
      user.isActive = data.is_active;
    }

    if (data.role_ids !== undefined) {
      if (this.isSelf(user.id, requestingUserId)) {
        throw new ForbiddenException('You cannot change your own roles');
      }
      await this.replaceRoles(user, data.role_ids);
    }

    await this.em.flush();
    await this.repo.populate(user, USER_POPULATE);
    return toUserResponse(user);
  }

  public async deactivate(id: string, requestingUserId?: string): Promise<boolean> {
    if (this.isSelf(id, requestingUserId)) {
      throw new ForbiddenException('You cannot deactivate your own account');
    }
    const user = await this.repo.findOne({ id });
    if (!user) return false;
    user.isActive = false;
    await this.em.flush();
    return true;
  }

  public async assertUniqueEmail(email: string): Promise<void> {
    const normalized = email.trim().toLowerCase();
    const existing = await this.repo.findOne({ email: normalized });
    if (existing) {
      throw new ConflictException(`Email already in use: ${normalized}`);
    }
  }

  private async attachRoles(user: User, roleIds: string[]): Promise<void> {
    const roles = await this.roleRepo.find({ id: { $in: roleIds }, isActive: true });
    this.assertRolesResolved(roleIds, roles);

    for (const role of roles) {
      this.em.persist(UserRole.create(user, role));
    }
  }

  private async replaceRoles(user: User, roleIds: string[]): Promise<void> {
    const existing = user.userRoles.isInitialized() ? user.userRoles.getItems() : [];
    for (const userRole of existing) {
      this.em.remove(userRole);
    }

    const roles = await this.roleRepo.find({ id: { $in: roleIds }, isActive: true });
    this.assertRolesResolved(roleIds, roles);

    for (const role of roles) {
      this.em.persist(UserRole.create(user, role));
    }
  }

  private assertRolesResolved(roleIds: string[], roles: Role[]): void {
    if (roles.length !== roleIds.length) {
      const resolved = new Set(roles.map((role) => role.id));
      const missing = roleIds.filter((id) => !resolved.has(id));
      throw new BadRequestException(`Roles not found: ${missing.join(', ')}`);
    }
  }

  private isSelf(userId: string, requestingUserId?: string): boolean {
    return requestingUserId != null && requestingUserId === userId;
  }
}
