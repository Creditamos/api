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
import {
  OperatorAcceptanceService,
  type OperatorAcceptanceSummary,
  type OperatorDecisionOutcome,
} from '../services/operator-acceptance.service';

/**
 * F21: termo do operador, um por proposta que ele assume. O bot manda o link;
 * a landing consulta o resumo (GET, sem dados do cliente) e registra a decisão
 * (POST). Públicas como as do cliente e do parceiro: o token aleatório de 48
 * hex é o fator de autorização.
 */
@IsPublic()
@Controller('operator-acceptance')
export class OperatorAcceptanceController {
  public constructor(private readonly service: OperatorAcceptanceService) {}

  @Get(':token')
  public async getByToken(@Param('token') token: string): Promise<OperatorAcceptanceSummary> {
    const summary: OperatorAcceptanceSummary | null = await this.service.getByToken(token);
    if (!summary) {
      throw new HttpException('Termo não encontrado ou link inválido', HttpStatus.NOT_FOUND);
    }
    return summary;
  }

  @Get(':token/signature')
  public async savedSignature(@Param('token') token: string): Promise<StreamableFile> {
    const image: Uint8Array | null = await this.service.getSavedSignature(token);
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
  ): Promise<{ token: string; outcome: OperatorDecisionOutcome }> {
    const result = await this.service.decide(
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
      throw new HttpException('Termo não encontrado ou link inválido', HttpStatus.NOT_FOUND);
    }
    return result;
  }
}
