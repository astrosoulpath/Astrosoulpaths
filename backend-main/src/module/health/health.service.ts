import {
  Injectable,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { RedisService } from '../../infrastructure/redis/redis.service';

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  private databaseProbe?: Promise<unknown>;
  private redisProbe?: Promise<boolean>;

  private async bounded<T>(probe: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        probe,
        new Promise<T>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('Dependency timeout')),
            3000,
          );
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async getHealthStatus() {
    const [database, redis] = await Promise.all([
      this.checkDatabase(),
      this.checkRedis(),
    ]);

    const status = database === 'up' && redis === 'up' ? 'ok' : 'degraded';

    return {
      status,
      timestamp: new Date().toISOString(),
      services: {
        database,
        redis,
      },
    };
  }

  private async checkDatabase() {
    try {
      if (!this.databaseProbe) {
        const probe = this.prisma.$queryRawUnsafe('SELECT 1');
        this.databaseProbe = Promise.resolve(probe);
        void this.databaseProbe.then(
          () => {
            this.databaseProbe = undefined;
          },
          () => {
            this.databaseProbe = undefined;
          },
        );
      }
      await this.bounded(this.databaseProbe);
      return 'up';
    } catch (error) {
      if (error instanceof Error) {
        throw new InternalServerErrorException('Database health check failed');
      }
      throw new InternalServerErrorException('Database health check failed');
    }
  }

  private async checkRedis() {
    const timeoutMs = 3000;

    try {
      if (!this.redisProbe) {
        this.redisProbe = this.redis.ping();
        void this.redisProbe.then(
          () => {
            this.redisProbe = undefined;
          },
          () => {
            this.redisProbe = undefined;
          },
        );
      }
      const isReady = await this.bounded(this.redisProbe);

      if (!isReady) {
        throw new ServiceUnavailableException(
          `Redis health check failed or timed out after ${timeoutMs}ms`,
        );
      }

      return 'up';
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        throw error;
      }

      throw new ServiceUnavailableException('Redis health check failed');
    }
  }
}
