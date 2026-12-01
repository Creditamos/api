import { Controller, Get } from '@nestjs/common';
import { AdminAuth } from '../../../common/decorators/admin-auth.decorator';
import { type DashboardSummary, ProposalsService } from '../services/proposals.service';

@AdminAuth()
@Controller('dashboard')
export class DashboardController {
  public constructor(private readonly proposalsService: ProposalsService) {}

  /** Totais dos cards do Painel (P18): uma requisição leve no lugar de duas listas inteiras. */
  @Get('summary')
  public summary(): Promise<DashboardSummary> {
    return this.proposalsService.getDashboardSummary();
  }
}
