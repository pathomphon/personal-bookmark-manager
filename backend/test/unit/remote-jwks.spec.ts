import { describe, expect, it } from 'vitest';
import { createLocalJWKSet, type JWTVerifyGetKey } from 'jose';
import {
  AuthenticationRequiredError,
  DependencyUnavailableError,
} from '../../src/errors/public-errors.js';
import { wrapTrustedKeyResolver } from '../../src/auth/remote-jwks.js';

const header = {
  alg: 'RS256',
  kid: 'selected-key',
} as Parameters<JWTVerifyGetKey>[0];
const token = {} as Parameters<JWTVerifyGetKey>[1];

function failingResolver(error: unknown): JWTVerifyGetKey {
  return (async () => {
    throw error;
  }) as JWTVerifyGetKey;
}

function codedError(code: string): Error {
  return Object.assign(new Error('sensitive resolver error'), { code });
}

describe('wrapTrustedKeyResolver', () => {
  it.each([
    { alg: 'RS256', kid: undefined },
    { alg: 'RS256', kid: '' },
    { alg: 'RS256', kid: '   ' },
  ])(
    'rejects a missing or blank protected-header kid before key resolution',
    async (protectedHeader) => {
      const resolver = wrapTrustedKeyResolver(
        failingResolver(codedError('ERR_JWKS_TIMEOUT')),
      );

      await expect(resolver(protectedHeader, token)).rejects.toBeInstanceOf(
        AuthenticationRequiredError,
      );
    },
  );

  it('classifies an unknown key as an authentication failure', async () => {
    const resolver = wrapTrustedKeyResolver(
      failingResolver(codedError('ERR_JWKS_NO_MATCHING_KEY')),
    );

    await expect(resolver(header, token)).rejects.toBeInstanceOf(
      AuthenticationRequiredError,
    );
  });

  it('classifies multiple matching trusted keys as an authentication failure', async () => {
    const resolver = wrapTrustedKeyResolver(
      failingResolver(codedError('ERR_JWKS_MULTIPLE_MATCHING_KEYS')),
    );

    await expect(
      resolver({ alg: 'RS256', kid: 'ambiguous' }, token),
    ).rejects.toBeInstanceOf(AuthenticationRequiredError);
  });

  it.each([
    'ERR_JWKS_TIMEOUT',
    'ERR_JWKS_INVALID',
    'ERR_JWK_INVALID',
    'ERR_JOSE_GENERIC',
    'ERR_JOSE_NOT_SUPPORTED',
  ])('classifies known remote JWKS dependency failure %s', async (code) => {
    const resolver = wrapTrustedKeyResolver(failingResolver(codedError(code)));

    await expect(resolver(header, token)).rejects.toBeInstanceOf(
      DependencyUnavailableError,
    );
  });

  it.each(['ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN'])(
    'classifies recognized Node fetch failure %s as dependency unavailable',
    async (code) => {
      const networkCause = codedError(code);
      const fetchFailure = new TypeError('fetch failed', {
        cause: networkCause,
      });
      const resolver = wrapTrustedKeyResolver(failingResolver(fetchFailure));

      await expect(resolver(header, token)).rejects.toBeInstanceOf(
        DependencyUnavailableError,
      );
    },
  );

  it('classifies the installed jose malformed-RSA DataError as dependency unavailable', async () => {
    const malformedJwksResolver = createLocalJWKSet({
      keys: [{ kty: 'RSA', kid: 'selected-key', alg: 'RS256' }],
    });
    const resolver = wrapTrustedKeyResolver(malformedJwksResolver);

    await expect(resolver(header, token)).rejects.toBeInstanceOf(
      DependencyUnavailableError,
    );
  });

  it.each([
    new Error('unexpected sentinel'),
    new TypeError('arbitrary type error'),
    new DOMException('unexpected operation failure', 'OperationError'),
    codedError('ERR_UNEXPECTED_SENTINEL'),
  ])('rethrows an unexpected resolver error unchanged', async (sentinel) => {
    const resolver = wrapTrustedKeyResolver(failingResolver(sentinel));

    await expect(resolver(header, token)).rejects.toBe(sentinel);
  });
});
