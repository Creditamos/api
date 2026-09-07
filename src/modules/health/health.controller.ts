import { Controller, Get } from '@nestjs/common';
import { IsPublic } from '../../common/decorators/public.decorator';

/**
 * Healthcheck público para orquestração (docker compose / monitoramento).
 * Não expõe dados do domínio.
 */
@IsPublic()
@Controller('health')
export class HealthController {
  @Get()
  public check(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
