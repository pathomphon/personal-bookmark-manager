import { describe, expect, it, vi } from 'vitest';
import type { RuntimeConfig } from '../../src/config/runtime-config.js';

const constructorCapture = vi.hoisted(() => ({
  adapters: [] as {
    readonly instance: object;
    readonly options: {
      readonly connectionString: string;
      readonly connectionTimeoutMillis: number;
    };
  }[],
  clientOptions: [] as { readonly adapter: object }[],
}));

vi.mock('@prisma/adapter-pg', () => {
  class CapturedPrismaPg {
    constructor(options: {
      readonly connectionString: string;
      readonly connectionTimeoutMillis: number;
    }) {
      constructorCapture.adapters.push({ instance: this, options });
    }
  }

  return { PrismaPg: CapturedPrismaPg };
});

vi.mock('../../src/generated/prisma/client.js', () => {
  class CapturedPrismaClient {
    constructor(options: { readonly adapter: object }) {
      constructorCapture.clientOptions.push(options);
    }
  }

  return {
    Prisma: { sql: vi.fn() },
    PrismaClient: CapturedPrismaClient,
  };
});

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

describe('PrismaService constructor', () => {
  it('passes one RuntimeConfig-backed PrismaPg adapter into the generated client', async () => {
    constructorCapture.adapters.length = 0;
    constructorCapture.clientOptions.length = 0;
    vi.stubEnv(
      'DATABASE_URL',
      'postgresql://environment-authority@127.0.0.1:5432/not_used',
    );

    try {
      const { PrismaService } =
        await import('../../src/database/prisma.service.js');

      new PrismaService(runtimeConfig);

      expect(constructorCapture.adapters).toHaveLength(1);
      const adapterOptions = constructorCapture.adapters[0]?.options;
      expect(Object.keys(adapterOptions ?? {}).sort()).toEqual([
        'connectionString',
        'connectionTimeoutMillis',
      ]);
      expect(
        adapterOptions?.connectionString === runtimeConfig.databaseUrl,
      ).toBe(true);
      expect(adapterOptions?.connectionTimeoutMillis).toBe(5000);
      expect(constructorCapture.clientOptions).toEqual([
        { adapter: constructorCapture.adapters[0]?.instance },
      ]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
