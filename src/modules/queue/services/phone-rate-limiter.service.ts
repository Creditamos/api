import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import IORedis, { type Redis } from 'ioredis';

const WINDOW_SECONDS = 60;
const MAX_MESSAGES_PER_WINDOW = 20;

@Injectable()
export class PhoneRateLimiterService implements OnModuleDestroy {
  private readonly logger: Logger = new Logger(PhoneRateLimiterService.name);
  private readonly redis: Redis;

  public constructor() {
    this.redis = new IORedis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379', 10),
      maxRetriesPerRequest: 1,
      lazyConnect: false,
    });
  }

  public async isAllowed(phone: string): Promise<boolean> {
    try {
      const key: string = `rate:phone:${phone}`;
      const current: number = await this.redis.incr(key);
      if (current === 1) {
        await this.redis.expire(key, WINDOW_SECONDS);
      }
      return current <= MAX_MESSAGES_PER_WINDOW;
    } catch (error) {
      this.logger.warn(
        `Rate limiter unavailable, allowing message (${phone})`,
        (error as Error).stack,
      );
      return true;
    }
  }

  public async onModuleDestroy(): Promise<void> {
    await this.redis.quit();
  }
}
