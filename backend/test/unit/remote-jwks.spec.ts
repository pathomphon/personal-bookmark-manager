import { describe, expect, it, vi } from 'vitest';
import type { JWTVerifyGetKey } from 'jose';
import {
  AuthenticationRequiredError,
  DependencyUnavailableError,
} from '../../src/errors/public-errors.js';
import { wrapTrustedKeyResolver } from '../../src/auth/remote-jwks.js';

const header = {} as Parameters<JWTVerifyGetKey>[0];
const token = {} as Parameters<JWTVerifyGetKey>[1];

function failingResolver(code: string): JWTVerifyGetKey {
  return (async () => {
    throw Object.assign(new Error('sensitive resolver error'), { code });
  }) as JWTVerifyGetKey;
}

describe('wrapTrustedKeyResolver', () => {
  it('classifies an unknown key as an authentication failure', async () => {
    const logger = { warn: vi.fn() };
    const resolver = wrapTrustedKeyResolver(
      failingResolver('ERR_JWKS_NO_MATCHING_KEY'),
      logger,
    );

    await expect(resolver(header, token)).rejects.toBeInstanceOf(
      AuthenticationRequiredError,
    );
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it.each([
    'ERR_JWKS_TIMEOUT',
    'ECONNREFUSED',
    'ERR_JWKS_INVALID',
    'ERR_JWKS_HTTP_ERROR',
  ])(
    'classifies JWKS dependency failure %s without sensitive logs',
    async (code) => {
      const logger = { warn: vi.fn() };
      const resolver = wrapTrustedKeyResolver(failingResolver(code), logger);

      await expect(resolver(header, token)).rejects.toBeInstanceOf(
        DependencyUnavailableError,
      );
      expect(logger.warn).toHaveBeenCalledWith(
        'oidc_jwks_dependency_unavailable',
      );
      expect(logger.warn).not.toHaveBeenCalledWith(
        expect.stringContaining('sensitive'),
      );
    },
  );
});
