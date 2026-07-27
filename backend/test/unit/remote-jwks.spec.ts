import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  type FetchImplementation,
  type JWTVerifyGetKey,
} from 'jose';
import {
  AuthenticationRequiredError,
  DependencyUnavailableError,
} from '../../src/errors/public-errors.js';
import type { RuntimeConfig } from '../../src/config/runtime-config.js';
import {
  createTrustedRemoteJwks,
  wrapTrustedKeyResolver,
} from '../../src/auth/remote-jwks.js';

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

function stubUnexpectedGlobalFetch() {
  const unexpectedGlobalFetch = vi.fn(async () => {
    throw new Error('global fetch must not run');
  });
  vi.stubGlobal('fetch', unexpectedGlobalFetch);
  return unexpectedGlobalFetch;
}

const config = {
  nodeEnv: 'test',
  databaseUrl: 'postgresql://unused:unused@127.0.0.1:5432/unused_test',
  oidc: {
    issuer: 'https://issuer.example.test/',
    audience: 'bookmark-api',
    jwksUri: 'https://jwks.example.test/keys',
    allowedAlgorithms: ['RS256'],
    maxTokenAgeSeconds: 60,
    clockToleranceSeconds: 0,
    jwksTimeoutMs: 100,
    jwksCacheMaxAgeMs: 1000,
    jwksCooldownMs: 0,
  },
} satisfies RuntimeConfig;

afterEach(() => {
  vi.unstubAllGlobals();
});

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
  ])('classifies known remote JWKS dependency failure %s', async (code) => {
    const resolver = wrapTrustedKeyResolver(failingResolver(codedError(code)));

    await expect(resolver(header, token)).rejects.toBeInstanceOf(
      DependencyUnavailableError,
    );
  });

  it.each(['ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'CERT_HAS_EXPIRED'])(
    'rethrows a direct resolver TypeError with nested %s unchanged',
    async (code) => {
      const networkCause = codedError(code);
      const fetchFailure = new TypeError('fetch failed', {
        cause: networkCause,
      });
      const resolver = wrapTrustedKeyResolver(failingResolver(fetchFailure));

      await expect(resolver(header, token)).rejects.toBe(fetchFailure);
    },
  );

  it.each([
    [
      'request timeout',
      new DOMException('private timeout detail', 'TimeoutError'),
    ],
    [
      'connection refusal',
      new TypeError('private fetch detail', {
        cause: codedError('ECONNREFUSED'),
      }),
    ],
    [
      'expired TLS certificate',
      new TypeError('private fetch detail', {
        cause: codedError('CERT_HAS_EXPIRED'),
      }),
    ],
  ])(
    'classifies an injected custom-fetch %s without preserving transport detail',
    async (_name, transportError) => {
      const unexpectedGlobalFetch = stubUnexpectedGlobalFetch();
      const injectedFetch = vi.fn(async () => {
        throw transportError;
      }) as unknown as FetchImplementation;
      const resolver = createTrustedRemoteJwks(config, injectedFetch);

      const rejection = await Promise.resolve(resolver(header, token)).catch(
        (error: unknown) => error,
      );

      expect(rejection).toBeInstanceOf(DependencyUnavailableError);
      expect(rejection).toMatchObject({
        message: 'Dependency unavailable',
      });
      expect(rejection).not.toHaveProperty('cause');
      expect(rejection).not.toBe(transportError);
      expect(injectedFetch).toHaveBeenCalledTimes(1);
      expect(unexpectedGlobalFetch).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['non-200 response', new Response('unavailable', { status: 503 })],
    ['malformed JSON', new Response('{', { status: 200 })],
    [
      'malformed JWKS',
      new Response(JSON.stringify({ keys: 'not-an-array' }), { status: 200 }),
    ],
  ])(
    'maps an actual jose custom-fetch %s to dependency unavailable',
    async (_name, response) => {
      const unexpectedGlobalFetch = stubUnexpectedGlobalFetch();
      const resolver = createTrustedRemoteJwks(
        config,
        (async () => response) as FetchImplementation,
      );

      await expect(resolver(header, token)).rejects.toBeInstanceOf(
        DependencyUnavailableError,
      );
      expect(unexpectedGlobalFetch).not.toHaveBeenCalled();
    },
  );

  it('maps an actual jose custom-fetch unknown kid to authentication required', async () => {
    const unexpectedGlobalFetch = stubUnexpectedGlobalFetch();
    const resolver = createTrustedRemoteJwks(
      config,
      (async () =>
        new Response(JSON.stringify({ keys: [] }), {
          status: 200,
        })) as FetchImplementation,
    );

    await expect(resolver(header, token)).rejects.toBeInstanceOf(
      AuthenticationRequiredError,
    );
    expect(unexpectedGlobalFetch).not.toHaveBeenCalled();
  });

  it('classifies the installed jose malformed-RSA DataError as dependency unavailable', async () => {
    const malformedJwksResolver = createLocalJWKSet({
      keys: [{ kty: 'RSA', kid: 'selected-key', alg: 'RS256' }],
    });
    const resolver = wrapTrustedKeyResolver(malformedJwksResolver);

    await expect(resolver(header, token)).rejects.toBeInstanceOf(
      DependencyUnavailableError,
    );
  });

  it('classifies an actual installed-jose unsupported RSA JWK feature as dependency unavailable', async () => {
    const { publicKey } = await generateKeyPair('RS256', {
      extractable: true,
    });
    const publicJwk = await exportJWK(publicKey);
    const jwks = {
      keys: [
        {
          ...publicJwk,
          kid: 'selected-key',
          alg: 'RS256',
          oth: [{ r: 'AQ', d: 'AQ', t: 'AQ' }],
        },
      ],
    };
    const installedJoseResolver = createLocalJWKSet(jwks);

    await expect(installedJoseResolver(header, token)).rejects.toMatchObject({
      name: 'JOSENotSupported',
      code: 'ERR_JOSE_NOT_SUPPORTED',
    });

    const resolver = wrapTrustedKeyResolver(createLocalJWKSet(jwks));
    await expect(resolver(header, token)).rejects.toBeInstanceOf(
      DependencyUnavailableError,
    );
  });

  it('does not classify JOSENotSupported outside the configured asymmetric invariant', async () => {
    const unsupportedAlgorithmError = codedError('ERR_JOSE_NOT_SUPPORTED');
    const resolver = wrapTrustedKeyResolver(
      failingResolver(unsupportedAlgorithmError),
    );

    await expect(
      resolver({ alg: 'ES256K', kid: 'selected-key' }, token),
    ).rejects.toBe(unsupportedAlgorithmError);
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
