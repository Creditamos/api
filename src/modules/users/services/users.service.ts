import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityManager } from '@mikro-orm/postgresql';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '../../auth/entities/role.entity';
import { User } from '../../auth/entities/user.entity';
import { UserRole } from '../../auth/entities/user-role.entity';
import { MailService } from '../../mail/mail.service';
import type { AcceptInviteDto, CreateUserDto, InviteUserDto, UpdateUserDto } from '../dto/user.dto';
import { toUserResponse, toUserResponseList, type UserResponse } from '../dto/user-response.dto';
import { buildInviteEmail } from '../invite-email';
import { createInviteToken, hashInviteToken, inviteTtlMs } from '../invite-token.util';

export interface InviteResult {
  user: UserResponse;
  /** Link do convite, para o admin copiar se o e-mail não sair. */
  inviteUrl: string;
  emailSent: boolean;
}

export interface InvitePreview {
  email: string;
  name: string;
  expiresAt: string;
}

const INVITE_INVALID = 'Este convite não é válido ou já foi usado.';
const INVITE_EXPIRED = 'Este convite expirou. Peça um novo convite a quem administra o painel.';

const USER_POPULATE: ('userRoles' | 'userRoles.role')[] = ['userRoles', 'userRoles.role'];

@Injectable()
export class UsersService {
  public constructor(
    @InjectRepository(User) private readonly repo: EntityRepository<User>,
    @InjectRepository(Role) private readonly roleRepo: EntityRepository<Role>,
    private readonly em: EntityManager,
    private readonly mailService: MailService,
  ) {}

  private readonly logger = new Logger(UsersService.name);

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
      // Senha definida pelo admin encerra um convite pendente.
      user.inviteTokenHash = null;
      user.inviteExpiresAt = null;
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

  /** P29: cria o usuário sem senha e envia o convite por e-mail. */
  public async invite(data: InviteUserDto): Promise<InviteResult> {
    const email: string = data.email.trim().toLowerCase();
    await this.assertUniqueEmail(email);

    const { token, hash } = createInviteToken();
    const user = User.invite({
      // Nome provisório até a pessoa aceitar (ela confirma ou troca no aceite).
      name: data.name?.trim() || email.split('@')[0] || email,
      email,
      inviteTokenHash: hash,
      inviteExpiresAt: new Date(Date.now() + inviteTtlMs()),
    });
    this.em.persist(user);

    if (data.role_ids && data.role_ids.length > 0) {
      await this.attachRoles(user, data.role_ids);
    }

    await this.em.flush();
    await this.repo.populate(user, USER_POPULATE);
    return { user: toUserResponse(user), ...(await this.deliverInvite(user, token)) };
  }

  /** Gera um link novo (o anterior deixa de valer) e reenvia o e-mail. */
  public async resendInvite(id: string): Promise<InviteResult | null> {
    const user = await this.repo.findOne({ id }, { populate: USER_POPULATE });
    if (!user) return null;
    if (!user.isInvitePending) {
      throw new ConflictException('Este usuário já aceitou o convite.');
    }
    if (!user.isActive) {
      throw new ConflictException('Reative o usuário antes de reenviar o convite.');
    }

    const { token, hash } = createInviteToken();
    user.inviteTokenHash = hash;
    user.inviteExpiresAt = new Date(Date.now() + inviteTtlMs());
    user.invitedAt = new Date();
    await this.em.flush();
    return { user: toUserResponse(user), ...(await this.deliverInvite(user, token)) };
  }

  /** Tela pública do convite: confere o link antes de pedir nome e senha. */
  public async previewInvite(token: string): Promise<InvitePreview> {
    const user = await this.findByInviteToken(token);
    return {
      email: user.email,
      name: user.name,
      expiresAt: (user.inviteExpiresAt as Date).toISOString(),
    };
  }

  /** Aceite: a pessoa define nome e senha; o link deixa de valer. */
  public async acceptInvite(data: AcceptInviteDto): Promise<{ email: string }> {
    const user = await this.findByInviteToken(data.token);
    user.name = data.name.trim();
    user.passwordHash = await Bun.password.hash(data.password, { algorithm: 'argon2id' });
    user.inviteTokenHash = null;
    user.inviteExpiresAt = null;
    await this.em.flush();
    this.logger.log(`invite_accepted user_id=${user.id}`);
    return { email: user.email };
  }

  private async findByInviteToken(token: string): Promise<User> {
    const user = await this.repo.findOne({ inviteTokenHash: hashInviteToken(token.trim()) });
    if (!user?.isInvitePending || !user.isActive || !user.inviteExpiresAt) {
      throw new NotFoundException(INVITE_INVALID);
    }
    if (user.inviteExpiresAt.getTime() <= Date.now()) {
      throw new GoneException(INVITE_EXPIRED);
    }
    return user;
  }

  private async deliverInvite(
    user: User,
    token: string,
  ): Promise<{ inviteUrl: string; emailSent: boolean }> {
    const path = `/convite/${token}`;
    const base: string = (process.env.SITE_URL ?? '').trim().replace(/\/+$/, '');
    const inviteUrl: string = base ? `${base}${path}` : path;

    // Sem a URL pública do painel o link do e-mail não abriria: não envia.
    const emailSent: boolean = base
      ? await this.mailService.send(
          buildInviteEmail({
            to: user.email,
            inviteUrl,
            expiresAt: user.inviteExpiresAt as Date,
          }),
        )
      : false;

    this.logger.log(`invite_sent user_id=${user.id} email_sent=${emailSent}`);
    return { inviteUrl, emailSent };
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
