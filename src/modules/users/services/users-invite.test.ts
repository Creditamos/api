import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import type { EntityRepository } from '@mikro-orm/core';
import type { EntityManager } from '@mikro-orm/postgresql';
import { ConflictException, GoneException, NotFoundException } from '@nestjs/common';
import type { Role } from '../../auth/entities/role.entity';
import { User } from '../../auth/entities/user.entity';
import type { MailMessage, MailService } from '../../mail/mail.service';
import { buildInviteEmail } from '../invite-email';
import { createInviteToken, hashInviteToken } from '../invite-token.util';
import { UsersService } from './users.service';

// P29: convite de usuário por e-mail.

function setup(users: User[] = []) {
  const sent: MailMessage[] = [];
  const store = [...users];

  const repo = {
    findOne: async (where: { id?: string; email?: string; inviteTokenHash?: string }) =>
      store.find(
        (u) =>
          (where.id !== undefined && u.id === where.id) ||
          (where.email !== undefined && u.email === where.email) ||
          (where.inviteTokenHash !== undefined && u.inviteTokenHash === where.inviteTokenHash),
      ) ?? null,
    populate: async () => {},
  } as unknown as EntityRepository<User>;

  const em = {
    persist: (entity: unknown) => {
      if (entity instanceof User) store.push(entity);
    },
    flush: async () => {},
  } as unknown as EntityManager;

  const mail = {
    send: async (message: MailMessage) => {
      sent.push(message);
      return true;
    },
  } as unknown as MailService;

  const service = new UsersService(repo, {} as EntityRepository<Role>, em, mail);
  return { service, sent, store };
}

function invitedUser(token: string, expiresInMs = 60_000): User {
  return User.invite({
    name: 'ana',
    email: 'ana@example.com',
    inviteTokenHash: hashInviteToken(token),
    inviteExpiresAt: new Date(Date.now() + expiresInMs),
  });
}

describe('P29 — token do convite', () => {
  it('guarda só o hash e gera tokens diferentes a cada convite', () => {
    const a = createInviteToken();
    const b = createInviteToken();
    expect(a.token).not.toBe(b.token);
    expect(a.hash).toBe(hashInviteToken(a.token));
    expect(a.hash).toHaveLength(64);
    expect(a.hash).not.toContain(a.token);
  });
});

describe('P29 — convidar usuário', () => {
  const originalSiteUrl = process.env.SITE_URL;
  beforeEach(() => {
    process.env.SITE_URL = 'https://painel.example.com/';
  });
  afterEach(() => {
    process.env.SITE_URL = originalSiteUrl;
  });

  it('cria o usuário sem senha, com status de convite pendente, e envia o e-mail', async () => {
    const { service, sent, store } = setup();
    const result = await service.invite({ email: 'Nova@Example.com' });

    expect(result.user.status).toBe('invited');
    expect(result.user.name).toBe('nova');
    expect(result.emailSent).toBe(true);
    expect(result.inviteUrl).toStartWith('https://painel.example.com/convite/');
    expect(store[0]?.passwordHash).toBeNull();
    expect(sent[0]?.to).toBe('nova@example.com');
    expect(sent[0]?.text).toContain(result.inviteUrl);
  });

  it('sem SITE_URL não envia e-mail e devolve o link relativo para copiar', async () => {
    process.env.SITE_URL = '';
    const { service, sent } = setup();
    const result = await service.invite({ email: 'nova@example.com' });
    expect(result.emailSent).toBe(false);
    expect(result.inviteUrl).toStartWith('/convite/');
    expect(sent).toHaveLength(0);
  });

  it('recusa e-mail já cadastrado', async () => {
    const { service } = setup([invitedUser('x')]);
    expect(service.invite({ email: 'ana@example.com' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('reenviar troca o token: o link antigo deixa de valer', async () => {
    const user = invitedUser('antigo');
    const { service } = setup([user]);
    await service.resendInvite(user.id);
    expect(user.inviteTokenHash).not.toBe(hashInviteToken('antigo'));
    expect(service.previewInvite('antigo')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('P29 — aceitar convite', () => {
  it('define nome e senha e invalida o link', async () => {
    const user = invitedUser('tok');
    const { service } = setup([user]);

    expect((await service.previewInvite('tok')).email).toBe('ana@example.com');
    await service.acceptInvite({ token: 'tok', name: ' Ana Souza ', password: 'Senha#2026qa' });

    expect(user.name).toBe('Ana Souza');
    expect(user.isInvitePending).toBe(false);
    expect(await Bun.password.verify('Senha#2026qa', user.passwordHash as string)).toBe(true);
    expect(user.inviteTokenHash).toBeNull();
    expect(service.previewInvite('tok')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('convite expirado responde 410', async () => {
    const { service } = setup([invitedUser('velho', -1000)]);
    expect(service.previewInvite('velho')).rejects.toBeInstanceOf(GoneException);
  });

  it('usuário desativado não aceita mais o convite', async () => {
    const user = invitedUser('tok');
    user.isActive = false;
    const { service } = setup([user]);
    expect(service.previewInvite('tok')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('não reenviar convite para quem já aceitou', async () => {
    const user = invitedUser('tok');
    user.passwordHash = 'hash';
    const { service } = setup([user]);
    expect(service.resendInvite(user.id)).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('P29 — e-mail do convite', () => {
  it('escapa o link no HTML e informa a validade', () => {
    const message = buildInviteEmail({
      to: 'ana@example.com',
      inviteUrl: 'https://painel.example.com/convite/a"b<c',
      expiresAt: new Date('2026-12-17T15:00:00Z'),
    });
    expect(message.html).not.toContain('a"b<c');
    expect(message.html).toContain('a&quot;b&lt;c');
    expect(message.text).toContain('17/12/2026');
  });
});
