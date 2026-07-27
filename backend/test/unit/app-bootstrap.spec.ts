import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { createApp, loggerLevelsForEnvironment } from '../../src/create-app.js';
import { startServer } from '../../src/bootstrap.js';

describe('createApp', () => {
  let app: INestApplication | undefined;

  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv(
      'DATABASE_URL',
      'postgresql://bookmark_test:test@127.0.0.1:55432/bookmark_manager_e2e',
    );
    vi.stubEnv('OIDC_ISSUER', 'http://127.0.0.1:4100/');
    vi.stubEnv('OIDC_AUDIENCE', 'bookmark-api');
    vi.stubEnv('OIDC_JWKS_URI', 'http://127.0.0.1:4100/jwks');
    vi.stubEnv('OIDC_ALLOWED_ALGORITHMS', 'RS256');
    vi.stubEnv('OIDC_MAX_TOKEN_AGE_SECONDS', '3600');
    vi.stubEnv('OIDC_CLOCK_TOLERANCE_SECONDS', '5');
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.unstubAllEnvs();
  });

  it('creates and initializes a Nest application', async () => {
    app = await createApp();
    await app.init();
    expect(app.getHttpServer()).toBeDefined();
  });

  it('uses explicit logger allowlists outside tests and silence only in tests', () => {
    expect(loggerLevelsForEnvironment('development')).toEqual([
      'error',
      'warn',
      'log',
      'debug',
      'verbose',
    ]);
    expect(loggerLevelsForEnvironment('production')).toEqual([
      'error',
      'warn',
      'log',
    ]);
    expect(loggerLevelsForEnvironment('test')).toBe(false);
  });

  it('enables shutdown hooks before production listen', async () => {
    const calls: string[] = [];
    const fakeApp = {
      enableShutdownHooks: () => calls.push('enableShutdownHooks'),
      listen: async (port: number) => {
        calls.push(`listen:${port}`);
      },
    } as unknown as INestApplication;

    await expect(startServer(async () => fakeApp, 4321)).resolves.toBe(fakeApp);
    expect(calls).toEqual(['enableShutdownHooks', 'listen:4321']);
  });
});
