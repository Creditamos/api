import type { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { BotSession } from '../whatsapp/bot-session.entity';

const CLEANUP_INTERVAL_MS: number = 15 * 60 * 1000;

@Injectable()
export class SessionCleanupService implements OnModuleInit, OnModuleDestroy {
  private readonly logger: Logger = new Logger(SessionCleanupService.name);
  private timer: ReturnType<typeof setInterval> | undefined;

  public constructor(
    @InjectRepository(BotSession) private readonly sessionRepo: EntityRepository<BotSession>,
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
      const result = await this.sessionRepo.nativeDelete({ expiresAt: { $lte: new Date() } });
      if (result > 0) {
        this.logger.log(`Removed ${result} expired bot session(s)`);
      }
    } catch (error) {
      this.logger.error('Failed to clean up expired bot sessions', (error as Error).stack);
    }
  }
}
