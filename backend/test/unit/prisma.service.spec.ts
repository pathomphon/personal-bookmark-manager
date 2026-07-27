import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RuntimeConfig } from '../../src/config/runtime-config.js';
import { Prisma } from '../../src/generated/prisma/client.js';
import { PrismaService } from '../../src/database/prisma.service.js';

const runtimeConfig: RuntimeConfig = {
  nodeEnv: 'test',
  databaseUrl:
    'postgresql://bookmark_test:bookmark_test@127.0.0.1:55432/bookmark_manager_e2e',
  oidc: {
    issuer: 'http://127.0.0.1:4100/',
    audience: 'bookmark-api',
    jwksUri: 'http://127.0.0.1:4100/jwks',
    allowedAlgorithms: ['RS256'],
    maxTokenAgeSeconds: 3600,
    clockToleranceSeconds: 5,
    jwksTimeoutMs: 5000,
    jwksCacheMaxAgeMs: 600000,
    jwksCooldownMs: 30000,
  },
};

describe('PrismaService', () => {
  let prisma: PrismaService | undefined;

  afterEach(async () => {
    await prisma?.$disconnect();
    prisma = undefined;
  });

  it('provides the generated Prisma raw-query client from injected runtime configuration', () => {
    prisma = new PrismaService(runtimeConfig);

    expect(prisma.$queryRaw).toBeTypeOf('function');
  });

  it('pings PostgreSQL with SELECT 1', async () => {
    prisma = new PrismaService(runtimeConfig);
    const queryRaw = vi.spyOn(prisma, '$queryRaw').mockResolvedValue([]);

    await prisma.ping();

    expect(queryRaw).toHaveBeenCalledWith(Prisma.sql`SELECT 1`);
  });

  it('disconnects its client during module shutdown', async () => {
    prisma = new PrismaService(runtimeConfig);
    const disconnect = vi.spyOn(prisma, '$disconnect').mockResolvedValue();

    await prisma.onModuleDestroy();

    expect(disconnect).toHaveBeenCalledOnce();
  });
});
