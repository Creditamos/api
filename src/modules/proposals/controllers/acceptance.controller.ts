import { Body, Controller, Get, HttpException, HttpStatus, Param, Post } from '@nestjs/common';
import { IsPublic } from '../../../common/decorators/public.decorator';
import { AcceptanceDecisionDto } from '../dto/acceptance-decision.dto';
import { AcceptanceService, type AcceptanceSummary } from '../services/acceptance.service';

/**
 * Fluxo público de aceite do cliente final.
 *
 * O cliente recebe via WhatsApp um link contendo o token de aceite da
 * proposta. A landing page consulta o resumo (GET) e registra a decisão
 * (POST). Ambas as rotas são públicas: o token aleatório de 48 hex é o
 * fator de autorização.
 */
@IsPublic()
@Controller('acceptance')
export class AcceptanceController {
  public constructor(private readonly acceptanceService: AcceptanceService) {}

  @Get(':token')
  public async getByToken(@Param('token') token: string): Promise<AcceptanceSummary> {
    const summary: AcceptanceSummary | null = await this.acceptanceService.getByToken(token);

    if (!summary) {
      throw new HttpException('Solicitação não encontrada ou link inválido', HttpStatus.NOT_FOUND);
    }

    return summary;
  }

  @Post(':token/decision')
  public async decide(
    @Param('token') token: string,
    @Body() dto: AcceptanceDecisionDto,
  ): Promise<{ token: string; outcome: string; status: string }> {
    const result = await this.acceptanceService.decide(token, dto.decision);

    if (result.outcome === 'invalid-state') {
      throw new HttpException('Solicitação não encontrada ou link inválido', HttpStatus.NOT_FOUND);
    }

    return result;
  }
}
