import {
  Body,
  Controller,
  Get,
  Headers,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import { IsPublic } from '../../../common/decorators/public.decorator';
import { Scope } from '../../../common/decorators/scope.decorator';
import { ApprovePartnerDto } from '../dto/approve-partner.dto';
import {
  type ApprovalResult,
  type InviteSummary,
  InvitesService,
  type PublicInvite,
  type RegistrationLinkInfo,
} from '../services/invites.service';

/** Aberturas da página do convite: até 30 por minuto por IP. */
const OPEN_RATE_LIMIT = { default: { limit: 30, ttl: 60_000 } };

/** Quem fez a ação no painel, para o histórico do link. */
function actorOf(request: Request): string {
  return request.user?.name || request.user?.email || 'Painel';
}

/** F30: link de convite de cada parceiro, na tela do parceiro. */
@AdminAuth()
@Controller('partners')
export class PartnerInvitesController {
  public constructor(private readonly invites: InvitesService) {}

  @Get(':id/invite')
  @Scope('clients:read')
  public summary(@Param('id', ParseUUIDPipe) id: string): Promise<InviteSummary> {
    return this.invites.summary(id);
  }

  /** Gera o link ou um novo; o anterior deixa de valer. */
  @Post(':id/invite')
  @Scope('clients:update')
  public renew(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: Request,
  ): Promise<InviteSummary> {
    return this.invites.renew(id, actorOf(request));
  }
}

/**
 * F31: convite da Creditamos (sem parceiro) e a página pública do convite.
 * `GET /invites/:token` é público: a landing mostra quem convida.
 */
@Controller('invites')
export class InvitesController {
  public constructor(private readonly invites: InvitesService) {}

  @Get('creditamos')
  @AdminAuth()
  @Scope('clients:read')
  public creditamos(): Promise<InviteSummary> {
    return this.invites.summary(null);
  }

  @Post('creditamos')
  @AdminAuth()
  @Scope('clients:update')
  public renewCreditamos(@Req() request: Request): Promise<InviteSummary> {
    return this.invites.renew(null, actorOf(request));
  }

  /** A landing repassa o navegador do visitante em `x-visitor-agent` (prévias não contam). */
  @Get(':token')
  @IsPublic()
  @Throttle(OPEN_RATE_LIMIT)
  public open(
    @Param('token') token: string,
    @Headers('x-visitor-agent') visitorAgent?: string,
    @Headers('user-agent') userAgent?: string,
  ): Promise<PublicInvite> {
    return this.invites.open(token.slice(0, 40), visitorAgent ?? userAgent);
  }
}

function assertCanUpdateLeads(request: Request): void {
  if (!request.userScopes?.has('leads:update')) {
    throw new HttpException('Você não tem permissão para esta ação.', HttpStatus.FORBIDDEN);
  }
}

/** "Aprovar como parceiro" num contato que chegou pelo convite (ou pelo site). */
@AdminAuth()
@Controller('leads')
export class LeadApprovalController {
  public constructor(private readonly invites: InvitesService) {}

  @Post(':id/approve-partner')
  @Scope('clients:create')
  public approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApprovePartnerDto,
    @Req() request: Request,
  ): Promise<ApprovalResult> {
    assertCanUpdateLeads(request);
    return this.invites.approve(
      id,
      {
        subclassId: dto.subclass_id,
        personType: dto.person_type,
        documentNumber: dto.document_number,
        name: dto.name,
        masterAgentId: dto.master_agent_id,
        productLineIds: dto.product_line_ids,
      },
      actorOf(request),
    );
  }

  /** F60: manda o Link 2 de novo, com um código novo. */
  @Post(':id/registration-link')
  @Scope('clients:create')
  public resendRegistration(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: Request,
  ): Promise<RegistrationLinkInfo> {
    assertCanUpdateLeads(request);
    return this.invites.resendRegistration(id);
  }
}
