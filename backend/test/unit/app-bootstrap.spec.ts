import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../../src/create-app.js';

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
});
