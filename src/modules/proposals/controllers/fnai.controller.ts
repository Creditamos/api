import { Controller, Get, HttpException, HttpStatus, Param } from '@nestjs/common';
import { IsPublic } from '../../../common/decorators/public.decorator';
import { type FnaiProposalResult, FnaiService } from '../services/fnai.service';

/**
 * Consulta pública para o controlador FNAI.
 *
 * O FNAI pergunta o resultado final de uma proposta pela referência externa
 * (`externalKey`) gerada na pré-análise do portal do banco. A rota é pública:
 * a própria `externalKey` (ex. `CT-...`) é o fator de autorização, seguindo o
 * mesmo modelo do link de aceite.
 */
@IsPublic()
@Controller('fnai')
export class FnaiController {
  public constructor(private readonly fnaiService: FnaiService) {}

  @Get('proposals/:externalKey')
  public async getProposalResult(
    @Param('externalKey') externalKey: string,
  ): Promise<FnaiProposalResult> {
    const result: FnaiProposalResult | null = await this.fnaiService.getProposalResult(externalKey);

    if (!result) {
      throw new HttpException(
        'Proposta não encontrada para a referência informada',
        HttpStatus.NOT_FOUND,
      );
    }

    return result;
  }
}
