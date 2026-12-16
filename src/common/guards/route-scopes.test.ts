import { describe, expect, it } from 'bun:test';
import { METHOD_METADATA, PATH_METADATA, ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum';
import { AuthController } from '../../modules/auth/controllers/auth.controller';
import { ClassificationsController } from '../../modules/clients/controllers/classifications.controller';
import { ClientsController } from '../../modules/clients/controllers/clients.controller';
import { PartnersController } from '../../modules/clients/controllers/partners.controller';
import {
  InvitesController,
  LeadApprovalController,
  PartnerInvitesController,
} from '../../modules/invites/controllers/invites.controller';
import { LeadsController } from '../../modules/leads/controllers/leads.controller';
import { OperatorsController } from '../../modules/operators/controllers/operators.controller';
import { ProductsController } from '../../modules/products/controllers/products.controller';
import { DashboardController } from '../../modules/proposals/controllers/dashboard.controller';
import {
  ProposalsController,
  statusTransitionScope,
} from '../../modules/proposals/controllers/proposals.controller';
import { RolesController } from '../../modules/roles/controllers/roles.controller';
import { ScopesController } from '../../modules/roles/controllers/scopes.controller';
import { SuppliersController } from '../../modules/suppliers/controllers/suppliers.controller';
import { UsersController } from '../../modules/users/controllers/users.controller';
import { WhatsappStatusController } from '../../modules/whatsapp/controllers/whatsapp-status.controller';
import { IS_PUBLIC_KEY } from '../metadata/public.metadata';
import { ADMIN_AUTH_KEY, SCOPES_KEY } from '../metadata/scopes.metadata';

/** Rotas de sessão que valem para qualquer usuário logado (o próprio perfil). */
const SESSION_ONLY: ReadonlySet<string> = new Set([
  'AuthController.me',
  'AuthController.uploadAvatar',
  'AuthController.removeAvatar',
  'AuthController.logout',
  'WhatsappStatusController.getStatus',
]);

const CONTROLLERS = [
  AuthController,
  ClassificationsController,
  ClientsController,
  LeadsController,
  PartnersController,
  PartnerInvitesController,
  InvitesController,
  LeadApprovalController,
  OperatorsController,
  ProductsController,
  DashboardController,
  ProposalsController,
  RolesController,
  ScopesController,
  SuppliersController,
  UsersController,
  WhatsappStatusController,
];

function meta<T>(key: string, ...targets: object[]): T | undefined {
  for (const target of targets) {
    const value: T | undefined = Reflect.getMetadata(key, target);
    if (value !== undefined) return value;
  }
  return undefined;
}

describe('P41 — permissões por rota', () => {
  it('toda rota administrativa exige um scope (exceto as do próprio perfil)', () => {
    const unscoped: string[] = [];

    for (const controller of CONTROLLERS) {
      const proto = controller.prototype as unknown as Record<string, unknown>;
      for (const name of Object.getOwnPropertyNames(proto)) {
        const handler = proto[name];
        if (name === 'constructor' || typeof handler !== 'function') continue;
        if (Reflect.getMetadata(METHOD_METADATA, handler) === undefined) continue;
        if (Reflect.getMetadata(PATH_METADATA, handler) === undefined) continue;
        if (meta<boolean>(IS_PUBLIC_KEY, handler, controller)) continue;

        const scopes: string[] = meta<string[]>(SCOPES_KEY, handler, controller) ?? [];
        const key = `${controller.name}.${name}`;
        if (scopes.length === 0 && !SESSION_ONLY.has(key)) unscoped.push(key);
        if (SESSION_ONLY.has(key)) {
          expect(meta<boolean>(ADMIN_AUTH_KEY, handler, controller)).toBe(true);
        }
      }
    }

    expect(unscoped).toEqual([]);
  });

  it('aprovar e rejeitar exigem scopes próprios', () => {
    expect(statusTransitionScope('APPROVED')).toBe('proposals:approve');
    expect(statusTransitionScope('REJECTED')).toBe('proposals:reject');
    expect(statusTransitionScope('SUBMITTED')).toBe('proposals:update');
    expect(statusTransitionScope('CANCELLED')).toBe('proposals:update');
  });
});

describe('P43 — corpo das rotas validado pela DTO', () => {
  it('todo @Body() tem uma classe como tipo (não `import type`)', () => {
    const untyped: string[] = [];

    for (const controller of CONTROLLERS) {
      for (const name of Object.getOwnPropertyNames(controller.prototype)) {
        const args: Record<string, { index: number }> =
          Reflect.getMetadata(ROUTE_ARGS_METADATA, controller, name) ?? {};
        const types: unknown[] =
          Reflect.getMetadata('design:paramtypes', controller.prototype, name) ?? [];

        for (const [key, { index }] of Object.entries(args)) {
          if (Number(key.split(':')[0]) !== RouteParamtypes.BODY) continue;
          if (types[index] === Object || types[index] === undefined) {
            untyped.push(`${controller.name}.${name}`);
          }
        }
      }
    }

    expect(untyped).toEqual([]);
  });
});
