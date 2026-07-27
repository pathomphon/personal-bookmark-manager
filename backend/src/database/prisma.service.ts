import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  RUNTIME_CONFIG,
  type RuntimeConfig,
} from '../config/runtime-config.js';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';

const CONNECTION_TIMEOUT_MS = 5000;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(RUNTIME_CONFIG) runtimeConfig: RuntimeConfig) {
    super({
      adapter: new PrismaPg({
        connectionString: runtimeConfig.databaseUrl,
        connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
      }),
    });
  }

  async ping(): Promise<void> {
    await this.$queryRaw(Prisma.sql`SELECT 1`);
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
