import { generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RuntimeConfig } from '../../src/config/runtime-config.js';
import type { OidcVerifier } from '../../src/auth/current-user.js';
import { inspectOidc } from '../../src/oidc/inspect-oidc.js';

const issuer = 'https://issuer.example.test/tenant/';
const audience = 'bookmark-api';
const execFileAsync = promisify(execFile);
const config: RuntimeConfig = {
  nodeEnv: 'production',
  databaseUrl: 'postgresql://unused:unused@127.0.0.1:5432/unused',
  oidc: {
    issuer,
    audience,
    jwksUri: 'https://issuer.example.test/tenant/keys',
    allowedAlgorithms: ['RS256'],
    maxTokenAgeSeconds: 3600,
    clockToleranceSeconds: 5,
    jwksTimeoutMs: 50,
    jwksCacheMaxAgeMs: 600000,
    jwksCooldownMs: 30000,
  },
};

let privateKey: Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];
let token: string;

beforeAll(async () => {
  ({ privateKey } = await generateKeyPair('RS256'));
  token = await new SignJWT({
    email: 'person@example.test',
    password: 'not-a-password',
  })
    .setProtectedHeader({ alg: 'RS256', typ: 'at+jwt', kid: 'private-kid' })
    .setIssuer(issuer)
    .setAudience([audience, 'another-audience'])
    .setSubject('private-subject')
    .setIssuedAt(1_000)
    .setExpirationTime(2_000)
    .setNotBefore(900)
    .sign(privateKey);
});

afterAll(() => vi.restoreAllMocks());

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function chunkedResponse(
  chunks: readonly Uint8Array[],
  contentLength?: string,
): { readonly response: Response; readonly wasCancelled: () => boolean } {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
    },
    cancel() {
      cancelled = true;
    },
  });
  return {
    response: new Response(body, {
      headers:
        contentLength === undefined ? {} : { 'content-length': contentLength },
    }),
    wasCancelled: () => cancelled,
  };
}

function unreadResponse(
  body: Uint8Array,
  contentLength: string,
): {
  readonly response: Response;
  readonly readCount: () => number;
  readonly wasCancelled: () => boolean;
} {
  let reads = 0;
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(body);
      controller.close();
    },
  });
  const instrumentedBody = {
    getReader() {
      reads += 1;
      return stream.getReader();
    },
    cancel() {
      cancelled = true;
      return stream.cancel();
    },
  } as unknown as ReadableStream<Uint8Array>;
  return {
    response: {
      ok: true,
      headers: new Headers({ 'content-length': contentLength }),
      body: instrumentedBody,
    } as Response,
    readCount: () => reads,
    wasCancelled: () => cancelled,
  };
}

function successfulFetch(): typeof fetch {
  return vi.fn(async (input: URL | RequestInfo) => {
    const url = input.toString();
    if (url.endsWith('/.well-known/openid-configuration')) {
      return jsonResponse({
        issuer,
        authorization_endpoint: 'https://issuer.example.test/authorize',
        token_endpoint: 'https://issuer.example.test/token',
        jwks_uri: config.oidc.jwksUri,
        response_types_supported: ['code'],
        code_challenge_methods_supported: ['S256'],
        id_token_signing_alg_values_supported: ['RS256'],
      });
    }

    if (url === config.oidc.jwksUri) {
      return jsonResponse({
        keys: [
          {
            kid: 'public-kid',
            kty: 'RSA',
            alg: 'RS256',
            n: 'private-key-material-must-not-appear',
            d: 'private-key-material-must-not-appear',
          },
        ],
      });
    }

    throw new Error('unexpected URL');
  }) as unknown as typeof fetch;
}

const verifiedVerifier: OidcVerifier = {
  verify: vi.fn(async () => ({ subject: 'private-subject' })),
};

describe('inspectOidc', () => {
  it('returns only approved safe observations after a verified access token', async () => {
    const report = await inspectOidc(
      config,
      {
        OIDC_SMOKE_ACCESS_TOKEN: token,
      },
      {
        fetch: successfulFetch(),
        now: () => new Date('2026-07-27T00:00:00.000Z'),
        verifier: verifiedVerifier,
      },
    );

    expect(report).toEqual({
      observedAt: '2026-07-27T00:00:00.000Z',
      discovery: {
        issuerMatches: true,
        authorizationEndpointPresent: true,
        tokenEndpointPresent: true,
        jwksUriMatches: true,
        responseTypesSupported: ['code'],
        codeChallengeMethodsSupported: ['S256'],
        idTokenSigningAlgorithms: ['RS256'],
      },
      jwks: {
        retrieval: 'success',
        keys: [{ kid: 'public-kid', kty: 'RSA', alg: 'RS256' }],
      },
      accessToken: {
        status: 'verified',
        header: { typ: 'at+jwt', alg: 'RS256', kidPresent: true },
        claims: {
          issuerMatches: true,
          audienceMatches: true,
          expNumeric: true,
          nbf: 'numeric',
          iatNumeric: true,
          subjectNonEmpty: true,
        },
      },
    });

    const output = JSON.stringify(report);
    expect(output).not.toContain(token);
    expect(output).not.toContain('private-subject');
    expect(output).not.toContain('private-key-material-must-not-appear');
    expect(output).not.toContain('person@example.test');
    expect(output).not.toContain('not-a-password');
  });

  it('does not decode or verify when the environment has no smoke access token', async () => {
    const verifier: OidcVerifier = { verify: vi.fn() };
    const report = await inspectOidc(
      config,
      {},
      {
        fetch: successfulFetch(),
        now: () => new Date('2026-07-27T00:00:00.000Z'),
        verifier,
      },
    );

    expect(report.accessToken).toEqual({ status: 'not-run' });
    expect(verifier.verify).not.toHaveBeenCalled();
  });

  it('uses the configured JWKS URI even when discovery advertises another URI', async () => {
    const fetchFn: typeof globalThis.fetch = vi.fn(
      async (input: URL | RequestInfo) => {
        const url = input.toString();
        if (url.endsWith('/.well-known/openid-configuration')) {
          return jsonResponse({
            issuer,
            jwks_uri: 'https://attacker.example.test/keys',
          });
        }
        if (url === config.oidc.jwksUri) return jsonResponse({ keys: [] });
        throw new Error('untrusted fetch');
      },
    ) as unknown as typeof globalThis.fetch;

    const report = await inspectOidc(
      config,
      {},
      { fetch: fetchFn, now: () => new Date(0) },
    );

    expect(report.discovery.jwksUriMatches).toBe(false);
    expect(report.jwks).toEqual({ retrieval: 'success', keys: [] });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('does not follow discovery or JWKS redirects and reports empty failed observations', async () => {
    const fetchFn = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            issuer,
            keys: [{ kty: 'RSA', kid: 'redirected-secret' }],
          }),
          {
            status: 302,
            headers: { location: 'https://attacker.example.test/redirect' },
          },
        ),
    ) as unknown as typeof globalThis.fetch;

    const report = await inspectOidc(config, {}, { fetch: fetchFn });

    expect(fetchFn).toHaveBeenCalledTimes(2);
    for (const call of vi.mocked(fetchFn).mock.calls) {
      expect(call[1]).toMatchObject({ redirect: 'manual' });
    }
    expect(report.discovery.issuerMatches).toBe(false);
    expect(report.jwks).toEqual({ retrieval: 'failed', keys: [] });
    expect(JSON.stringify(report)).not.toContain('redirected-secret');
  });

  it('keeps failed discovery, malformed JWKS, and failed token verification non-sensitive', async () => {
    const report = await inspectOidc(
      config,
      { OIDC_SMOKE_ACCESS_TOKEN: token },
      {
        fetch: vi.fn(async () =>
          jsonResponse({ keys: 'not-an-array' }, 500),
        ) as unknown as typeof fetch,
        now: () => new Date(0),
        verifier: {
          verify: vi.fn(async () => Promise.reject(new Error('token details'))),
        },
      },
    );

    expect(report.discovery).toEqual({
      issuerMatches: false,
      authorizationEndpointPresent: false,
      tokenEndpointPresent: false,
      jwksUriMatches: false,
      responseTypesSupported: [],
      codeChallengeMethodsSupported: [],
      idTokenSigningAlgorithms: [],
    });
    expect(report.jwks).toEqual({ retrieval: 'failed', keys: [] });
    expect(report.accessToken).toEqual({ status: 'failed' });
    expect(JSON.stringify(report)).not.toContain('token details');
  });

  it('reports scalar audience and invalid optional nbf as safe claim states', async () => {
    const scalarToken = await new SignJWT({
      nbf: 'not-a-number',
    } as unknown as JWTPayload)
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject('private-subject')
      .setIssuedAt(1_000)
      .setExpirationTime(2_000)
      .sign(privateKey);
    const report = await inspectOidc(
      config,
      { OIDC_SMOKE_ACCESS_TOKEN: scalarToken },
      {
        fetch: successfulFetch(),
        now: () => new Date(0),
        verifier: verifiedVerifier,
      },
    );

    expect(report.accessToken.claims).toMatchObject({
      audienceMatches: true,
      nbf: 'invalid',
      subjectNonEmpty: true,
    });
  });

  it('rejects deceptive chunked discovery data above the body limit without outputting it', async () => {
    const sensitiveBody = JSON.stringify({
      issuer,
      response_types_supported: ['oversized-discovery-secret'],
      padding: 'x'.repeat(262_144),
    });
    const oversizedDiscovery = chunkedResponse(
      [new TextEncoder().encode(sensitiveBody)],
      '1',
    );
    const report = await inspectOidc(
      config,
      {},
      {
        fetch: vi.fn(async (input: URL | RequestInfo) =>
          input.toString().endsWith('/.well-known/openid-configuration')
            ? oversizedDiscovery.response
            : jsonResponse({ keys: [] }),
        ) as unknown as typeof fetch,
        now: () => new Date(0),
      },
    );

    expect(oversizedDiscovery.wasCancelled()).toBe(true);
    expect(report.discovery.responseTypesSupported).toEqual([]);
    expect(JSON.stringify(report)).not.toContain('oversized-discovery-secret');
  });

  it('rejects absent-length chunked JWKS data above the body limit without outputting it', async () => {
    const sensitiveBody = JSON.stringify({
      keys: [{ kty: 'RSA', kid: 'oversized-jwks-secret' }],
      padding: 'x'.repeat(262_144),
    });
    const oversizedJwks = chunkedResponse([
      new TextEncoder().encode(sensitiveBody),
    ]);
    const report = await inspectOidc(
      config,
      {},
      {
        fetch: vi.fn(async (input: URL | RequestInfo) =>
          input.toString() === config.oidc.jwksUri
            ? oversizedJwks.response
            : jsonResponse({ issuer, jwks_uri: config.oidc.jwksUri }),
        ) as unknown as typeof fetch,
        now: () => new Date(0),
      },
    );

    expect(oversizedJwks.wasCancelled()).toBe(true);
    expect(report.jwks).toEqual({ retrieval: 'failed', keys: [] });
    expect(JSON.stringify(report)).not.toContain('oversized-jwks-secret');
  });

  it('cancels a valid oversized Content-Length response before reading its stream', async () => {
    const oversizedDiscovery = unreadResponse(
      new TextEncoder().encode('{"issuer":"unread-sensitive-value"}'),
      '262145',
    );
    const report = await inspectOidc(
      config,
      {},
      {
        fetch: vi.fn(async (input: URL | RequestInfo) =>
          input.toString().endsWith('/.well-known/openid-configuration')
            ? oversizedDiscovery.response
            : jsonResponse({ keys: [] }),
        ) as unknown as typeof fetch,
        now: () => new Date(0),
      },
    );

    expect(oversizedDiscovery.readCount()).toBe(0);
    expect(oversizedDiscovery.wasCancelled()).toBe(true);
    expect(JSON.stringify(report)).not.toContain('unread-sensitive-value');
  });

  it('deduplicates and caps discovery and JWKS summaries without partial oversized strings', async () => {
    const discoveryValues = Array.from(
      { length: 32 },
      (_value, index) => `type-${index}`,
    );
    const keySummaries = Array.from({ length: 32 }, (_value, index) => ({
      kty: 'RSA',
      kid: `kid-${index}`,
      alg: 'RS256',
    }));
    const report = await inspectOidc(
      config,
      {},
      {
        fetch: vi.fn(async (input: URL | RequestInfo) => {
          if (input.toString().endsWith('/.well-known/openid-configuration')) {
            return jsonResponse({
              issuer,
              jwks_uri: config.oidc.jwksUri,
              response_types_supported: [
                ...discoveryValues,
                'type-0',
                'past-the-limit',
                'x'.repeat(257),
              ],
            });
          }
          return jsonResponse({
            keys: [
              ...keySummaries,
              keySummaries[0],
              { kty: 'RSA', kid: 'past-the-limit', alg: 'RS256' },
              { kty: 'RSA', kid: 'x'.repeat(257), alg: 'RS256' },
            ],
          });
        }) as unknown as typeof fetch,
        now: () => new Date(0),
      },
    );

    expect(report.discovery.responseTypesSupported).toEqual(discoveryValues);
    expect(report.jwks.keys).toEqual(keySummaries);
    expect(JSON.stringify(report)).not.toContain('past-the-limit');
    expect(JSON.stringify(report)).not.toContain('x'.repeat(257));
  });

  async function runCompiledCli(arguments_: readonly string[]) {
    let result: {
      readonly code?: number;
      readonly stdout?: string;
      readonly stderr?: string;
    };
    try {
      const success = await execFileAsync(process.execPath, [
        'dist/oidc/inspect-oidc.js',
        ...arguments_,
      ]);
      result = { code: 0, ...success };
    } catch (error) {
      result = error as {
        readonly code?: number;
        readonly stdout?: string;
        readonly stderr?: string;
      };
    }
    return result;
  }

  it('rejects a harmless CLI argument before examining runtime configuration', async () => {
    const result = await runCompiledCli(['--safe-test']);

    expect(result.code).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toBe(
      'OIDC inspection does not accept command-line arguments.\n',
    );
  });

  it('reports missing runtime configuration when invoked without arguments', async () => {
    const result = await runCompiledCli([]);

    expect(result.code).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toBe(
      'OIDC inspection could not start with the current runtime configuration.\n',
    );
  });
});
