import { EntityRepository } from '@mikro-orm/core';
import { InjectRepository } from '@mikro-orm/nestjs';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { BotSession, VEHICLE_DOCUMENTS_KEY } from '../../bot-flow/entities/bot-session.entity';
import { StorageService } from '../../storage/storage.service';

const CLEANUP_INTERVAL_MS: number = 15 * 60 * 1000;

@Injectable()
export class SessionCleanupService implements OnModuleInit, OnModuleDestroy {
  private readonly logger: Logger = new Logger(SessionCleanupService.name);
  private timer: NodeJS.Timer | undefined;

  public constructor(
    @InjectRepository(BotSession)
    private readonly sessionRepo: EntityRepository<BotSession>,
    private readonly storage: StorageService,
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
      const now: Date = new Date();
      // F52: o documento de uma indicação abandonada sai junto com a sessão.
      const expired: BotSession[] = await this.sessionRepo
        .getEntityManager()
        .fork()
        .find(BotSession, { expiresAt: { $lte: now } });
      const keys: string[] = expired.flatMap((session) =>
        (session.getTempDataKey<{ key: string }[]>(VEHICLE_DOCUMENTS_KEY) ?? []).map(
          (document) => document.key,
        ),
      );
      const result: number = await this.sessionRepo.nativeDelete({ expiresAt: { $lte: now } });
      for (const key of keys) await this.storage.deleteProposalFile(key);
      if (result > 0) {
        this.logger.log(`Removed ${result} expired bot session(s)`);
      }
    } catch (error: unknown) {
      this.logger.error('Failed to clean up expired bot sessions', (error as Error).stack);
    }
  }
}
