import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import { Scope } from '../../../common/decorators/scope.decorator';
import { parseActiveFilter } from '../../../common/utils/active-filter.util';
import {
  type PartnerBotActivity,
  type PartnerIndication,
  type PartnerSummary,
  PartnersService,
} from '../services/partners.service';

/** F29: tela de Parceiros (quem indica), separada dos clientes. */
@AdminAuth()
@Controller('partners')
export class PartnersController {
  public constructor(private readonly partners: PartnersService) {}

  /** `?active=all` traz também os inativos; `false`, só os inativos. Padrão: ativos. */
  @Get()
  @Scope('clients:read')
  public list(@Query('active') active?: string): Promise<PartnerSummary[]> {
    return this.partners.list(parseActiveFilter(active));
  }

  @Get(':id')
  @Scope('clients:read')
  public findOne(@Param('id', ParseUUIDPipe) id: string): Promise<PartnerSummary> {
    return this.partners.findOne(id);
  }

  @Get(':id/indications')
  @Scope('clients:read')
  public indications(@Param('id', ParseUUIDPipe) id: string): Promise<PartnerIndication[]> {
    return this.partners.indications(id);
  }

  /** F54: conversa do bot e tentativas do parceiro. Pede `proposals:read`, como a conversa da proposta. */
  @Get(':id/bot-activity')
  @Scope('proposals:read')
  public botActivity(@Param('id', ParseUUIDPipe) id: string): Promise<PartnerBotActivity> {
    return this.partners.botActivity(id);
  }
}
