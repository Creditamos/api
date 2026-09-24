import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { loadBankPortalConfig } from '../../bank-portal/bank-portal.config';
import { WhatsappProvider } from '../../whatsapp/providers/whatsapp.provider';
import { PortalSubmissionService } from './portal-submission.service';

/**
 * Rotina periódica de envio de propostas aceitas (`SUBMITTED`) para a
 * pré-análise do portal do banco.
 *
 * A submissão também é disparada inline no aceite do cliente; esta rotina
 * garante que propostas criadas por outros caminhos (painel) ou que ficaram
 * para trás sejam enviadas. Só roda quando `PORTAL_ENABLED=true`.
 */
@Injectable()
export class PortalSubmissionScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger: Logger = new Logger(PortalSubmissionScheduler.name);
  private timer: NodeJS.Timer | undefined;

  public constructor(
    private readonly submissionService: PortalSubmissionService,
    private readonly whatsappProvider: WhatsappProvider,
  ) {}

  public onModuleInit(): void {
    const config = loadBankPortalConfig();
    if (!config.enabled) {
      this.logger.log('Portal pre-analysis disabled (PORTAL_ENABLED=false), scheduler not started');
      return;
    }

    void this.run();
    this.timer = setInterval(() => void this.run(), config.submissionIntervalMs);
  }

  public onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  private async run(): Promise<void> {
    try {
      await this.submissionService.processPendingSubmissions(50, (notification) =>
        this.whatsappProvider.sendMessage(notification.phone, notification.text),
      );
    } catch (error: unknown) {
      this.logger.error('Portal submission routine failed', (error as Error).stack);
    }
  }
}
