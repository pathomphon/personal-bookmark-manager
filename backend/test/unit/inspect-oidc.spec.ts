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

  it('activates the built command without accepting configuration through argv', async () => {
    let result: {
      readonly code?: number;
      readonly stdout?: string;
      readonly stderr?: string;
    };
    try {
      const success = await execFileAsync(process.execPath, [
        'dist/oidc/inspect-oidc.js',
      ]);
      result = { code: 0, ...success };
    } catch (error) {
      result = error as {
        readonly code?: number;
        readonly stdout?: string;
        readonly stderr?: string;
      };
    }

    expect(result.code).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toBe(
      'OIDC inspection could not start with the current runtime configuration.\n',
    );
  });
});
