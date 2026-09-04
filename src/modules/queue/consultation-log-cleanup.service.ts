import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConsultationLog } from '../whatsapp/consultation-log.entity';

const CLEANUP_INTERVAL_MS: number = 24 * 60 * 60 * 1000;
const RETENTION_DAYS: number = 90;

@Injectable()
export class ConsultationLogCleanupService implements OnModuleInit, OnModuleDestroy {
  private readonly logger: Logger = new Logger(ConsultationLogCleanupService.name);
  private timer: ReturnType<typeof setInterval> | undefined;

  public constructor(
    @InjectRepository(ConsultationLog)
    private readonly consultationLogRepo: EntityRepository<ConsultationLog>,
  ) {}

  public onModuleInit(): void {
    void this.cleanupExpired();
    this.timer = setInterval(() => void this.cleanupExpired(), CLEANUP_INTERVAL_MS);
  }

  public onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  private async cleanupExpired(): Promise<void> {
    try {
      const cutoff: Date = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
      const result: number = await this.consultationLogRepo.nativeDelete({
        createdAt: { $lte: cutoff },
      });
      if (result > 0) {
        this.logger.log(`Removed ${result} consultation log(s) older than ${RETENTION_DAYS} days`);
      }
    } catch (error) {
      this.logger.error('Failed to clean up consultation logs', (error as Error).stack);
    }
  }
}
