import { EntityManager } from '@mikro-orm/core';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { AdminSession } from './admin-session.entity';

const CLEANUP_INTERVAL_MS: number = 15 * 60 * 1000;
/** Sessões revogadas são mantidas por um período para auditoria. */
const REVOKED_RETENTION_MS: number = 30 * 24 * 60 * 60 * 1000;

/**
 * Remove sessões administrativas expiradas e revogadas antigas,
 * no mesmo padrão dos cleanups existentes do QueueModule.
 */
@Injectable()
export class AdminSessionCleanupService implements OnModuleInit, OnModuleDestroy {
  private readonly logger: Logger = new Logger(AdminSessionCleanupService.name);
  private timer: NodeJS.Timeout | undefined;

  public constructor(private readonly em: EntityManager) {}

  public onModuleInit(): void {
    void this.cleanup();
    this.timer = setInterval(() => void this.cleanup(), CLEANUP_INTERVAL_MS);
  }

  public onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  private async cleanup(): Promise<void> {
    try {
      const now: Date = new Date();
      const revokedCutoff: Date = new Date(now.getTime() - REVOKED_RETENTION_MS);

      const expired: number = await this.em.nativeDelete(AdminSession, {
        expiresAt: { $lte: now },
        revokedAt: null,
      });

      const staleRevoked: number = await this.em.nativeDelete(AdminSession, {
        revokedAt: { $ne: null, $lte: revokedCutoff },
      });

      if (expired + staleRevoked > 0) {
        this.logger.log(
          `Removed ${expired} expired and ${staleRevoked} stale revoked admin session(s)`,
        );
      }
    } catch (error: unknown) {
      this.logger.error('Failed to clean up admin sessions', (error as Error).stack);
    }
  }
}
