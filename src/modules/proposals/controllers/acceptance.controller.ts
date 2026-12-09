import {
  Body,
  Controller,
  Get,
  Headers,
  HttpException,
  HttpStatus,
  Ip,
  Param,
  Post,
  StreamableFile,
} from '@nestjs/common';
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

  /** Assinatura já salva do cliente (só enquanto a proposta aguarda o aceite). */
  @Get(':token/signature')
  public async savedSignature(@Param('token') token: string): Promise<StreamableFile> {
    const image: Uint8Array | null = await this.acceptanceService.getSavedSignature(token);
    if (!image) throw new HttpException('Assinatura não encontrada', HttpStatus.NOT_FOUND);
    return new StreamableFile(image, { type: 'image/png', length: image.byteLength });
  }

  @Post(':token/decision')
  public async decide(
    @Param('token') token: string,
    @Body() dto: AcceptanceDecisionDto,
    @Ip() ip: string,
    @Headers('x-forwarded-for') forwardedFor?: string,
    @Headers('user-agent') userAgent?: string,
  ): Promise<{ token: string; outcome: string; status: string }> {
    const result = await this.acceptanceService.decide(
      token,
      dto.decision,
      {
        signature: dto.signature,
        useSavedSignature: dto.use_saved_signature,
        termVersion: dto.term_version,
      },
      { ip: forwardedFor?.split(',')[0]?.trim() || ip, userAgent },
    );

    if (result.outcome === 'invalid-state') {
      throw new HttpException('Solicitação não encontrada ou link inválido', HttpStatus.NOT_FOUND);
    }

    return result;
  }
}
