import type { INestApplication } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createE2eApp } from '../support/create-e2e-app.js';
import { E2E_SUBJECTS, LoopbackJwksServer } from '../support/jwks-server.js';

const readyDatabaseUrl =
  'postgresql://bookmark_test:bookmark_test@127.0.0.1:55432/bookmark_manager_e2e';
const unreachableDatabaseUrl =
  'postgresql://bookmark_test:bookmark_test@127.0.0.1:55433/bookmark_manager_e2e';
const authenticationRequired = {
  statusCode: 401,
  code: 'AUTHENTICATION_REQUIRED',
  message: 'Authentication required',
};
const serviceUnavailable = {
  statusCode: 503,
  code: 'SERVICE_UNAVAILABLE',
  message: 'Service temporarily unavailable',
};
const internalServerError = {
  statusCode: 500,
  message: 'Internal server error',
};
const uuidV4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('foundation routes', () => {
  let app: INestApplication | undefined;
  let closeApp: (() => Promise<void>) | undefined;
  let jwksServer: LoopbackJwksServer | undefined;

  beforeEach(async () => {
    jwksServer = await LoopbackJwksServer.create();
    await jwksServer.start();
    const e2e = await createE2eApp(jwksServer, readyDatabaseUrl);
    app = e2e.app;
    closeApp = e2e.close;
  });

  afterEach(async () => {
    await closeApp?.();
    await jwksServer?.stop();
    app = undefined;
    closeApp = undefined;
    jwksServer = undefined;
  });

  it('returns readiness without requiring a token', async () => {
    const response = await request(app!.getHttpServer()).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('rejects an unauthenticated identity request with the uniform body', async () => {
    const response = await request(app!.getHttpServer()).get('/me');

    expect(response.status).toBe(401);
    expect(response.body).toEqual(authenticationRequired);
  });

  it('returns only the verified subject for a real signed token', async () => {
    const token = await jwksServer!.sign(E2E_SUBJECTS.alice);
    const response = await request(app!.getHttpServer())
      .get('/me')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ subject: E2E_SUBJECTS.alice });
  });

  it('ignores owner-like query, header, and body input', async () => {
    const token = await jwksServer!.sign(E2E_SUBJECTS.alice);
    const response = await request(app!.getHttpServer())
      .get('/me?subject=bob')
      .set('Authorization', `Bearer ${token}`)
      .set('X-User-Id', E2E_SUBJECTS.bob)
      .send({ ownerId: E2E_SUBJECTS.bob });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ subject: E2E_SUBJECTS.alice });
  });
});

describe('foundation dependency isolation', () => {
  let app: INestApplication | undefined;
  let closeApp: (() => Promise<void>) | undefined;
  let jwksServer: LoopbackJwksServer | undefined;

  beforeEach(async () => {
    jwksServer = await LoopbackJwksServer.create();
    await jwksServer.start();
    const e2e = await createE2eApp(jwksServer, unreachableDatabaseUrl);
    app = e2e.app;
    closeApp = e2e.close;
  });

  afterEach(async () => {
    await closeApp?.();
    await jwksServer?.stop();
    app = undefined;
    closeApp = undefined;
    jwksServer = undefined;
  });

  it('returns a sanitized service-unavailable response when PostgreSQL is unreachable', async () => {
    const response = await request(app!.getHttpServer()).get('/health');

    expect(response.status).toBe(503);
    expect(response.body).toEqual(serviceUnavailable);
    expect(JSON.stringify(response.body)).not.toMatch(
      /postgres|database|55433/i,
    );
  });

  it('serves a valid identity while PostgreSQL is unreachable', async () => {
    const token = await jwksServer!.sign(E2E_SUBJECTS.alice);
    const response = await request(app!.getHttpServer())
      .get('/me')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ subject: E2E_SUBJECTS.alice });
  });
});

describe('OIDC credential and JWKS adversarial matrix', () => {
  let app: INestApplication | undefined;
  let closeApp: (() => Promise<void>) | undefined;
  let jwksServer: LoopbackJwksServer | undefined;

  async function startApp(timing = {}) {
    const e2e = await createE2eApp(jwksServer!, readyDatabaseUrl, timing);
    app = e2e.app;
    closeApp = e2e.close;
  }

  async function identityResponse(
    token: string | undefined,
    suppliedCorrelationId?: string,
  ) {
    const call = request(app!.getHttpServer()).get('/me');
    if (token !== undefined) call.set('Authorization', token);
    if (suppliedCorrelationId !== undefined) {
      call.set('X-Correlation-Id', suppliedCorrelationId);
    }
    return call;
  }

  beforeEach(async () => {
    jwksServer = await LoopbackJwksServer.create();
    await jwksServer.start();
    await startApp();
  });

  afterEach(async () => {
    // Network shutdown must never inherit a mocked clock.
    vi.useRealTimers();
    vi.restoreAllMocks();
    await closeApp?.();
    await jwksServer?.stop();
    app = undefined;
    closeApp = undefined;
    jwksServer = undefined;
  });

  it.each([
    ['missing header', async () => undefined],
    ['Basic credentials', async () => 'Basic Zm9vOmJhcg=='],
    ['empty Bearer credential', async () => 'Bearer '],
    ['malformed compact JWT', async () => 'Bearer not.a.jwt'],
    [
      'invalid signature',
      async (server: LoopbackJwksServer) =>
        `Bearer ${await server.signWithInvalidSignature()}`,
    ],
    [
      'unsupported algorithm',
      async (server: LoopbackJwksServer) =>
        `Bearer ${await server.signWithUnsupportedAlgorithm()}`,
    ],
    [
      'wrong issuer',
      async (server: LoopbackJwksServer) =>
        `Bearer ${await server.sign(E2E_SUBJECTS.alice, {
          claims: { iss: 'http://127.0.0.1/wrong-issuer' },
        })}`,
    ],
    [
      'wrong audience',
      async (server: LoopbackJwksServer) =>
        `Bearer ${await server.sign(E2E_SUBJECTS.alice, {
          claims: { aud: 'wrong-audience' },
        })}`,
    ],
    [
      'expired token',
      async (server: LoopbackJwksServer) =>
        `Bearer ${await server.sign(E2E_SUBJECTS.alice, {
          claims: { exp: Math.floor(Date.now() / 1000) - 1 },
        })}`,
    ],
    [
      'future not-before',
      async (server: LoopbackJwksServer) =>
        `Bearer ${await server.sign(E2E_SUBJECTS.alice, {
          claims: { nbf: Math.floor(Date.now() / 1000) + 60 },
        })}`,
    ],
    [
      'missing issued-at',
      async (server: LoopbackJwksServer) =>
        `Bearer ${await server.sign(E2E_SUBJECTS.alice, {
          claims: { iat: undefined },
        })}`,
    ],
    [
      'invalid issued-at',
      async (server: LoopbackJwksServer) =>
        `Bearer ${await server.sign(E2E_SUBJECTS.alice, {
          claims: { iat: 'not-a-number' },
        })}`,
    ],
    [
      'future issued-at',
      async (server: LoopbackJwksServer) =>
        `Bearer ${await server.sign(E2E_SUBJECTS.alice, {
          claims: { iat: Math.floor(Date.now() / 1000) + 60 },
        })}`,
    ],
    [
      'too-old issued-at',
      async (server: LoopbackJwksServer) =>
        `Bearer ${await server.sign(E2E_SUBJECTS.alice, {
          claims: { iat: Math.floor(Date.now() / 1000) - 301 },
        })}`,
    ],
    [
      'missing subject',
      async (server: LoopbackJwksServer) =>
        `Bearer ${await server.sign(E2E_SUBJECTS.alice, {
          claims: { sub: undefined },
        })}`,
    ],
    [
      'empty subject',
      async (server: LoopbackJwksServer) => `Bearer ${await server.sign('')}`,
    ],
  ])('returns the uniform 401 body for %s', async (_caseName, makeHeader) => {
    const warn = vi.spyOn(Logger.prototype, 'warn');
    const response = await identityResponse(await makeHeader(jwksServer!));

    expect(response.status).toBe(401);
    expect(response.body).toEqual(authenticationRequired);
    expect(response.headers['x-correlation-id']).toBeUndefined();
    expect(warn.mock.calls).toEqual([]);
  });

  it('treats an unknown kid from a normal JWKS response as authentication failure', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn');
    const token = await jwksServer!.sign(E2E_SUBJECTS.alice, {
      kid: 'unknown-kid',
    });
    const response = await identityResponse(`Bearer ${token}`);

    expect(response.status).toBe(401);
    expect(response.body).toEqual(authenticationRequired);
    // jose performs its normal unknown-kid retry after a successful initial load.
    expect(jwksServer!.requestCount).toBe(2);
    expect(response.headers['x-correlation-id']).toBeUndefined();
    expect(warn.mock.calls).toEqual([]);
  });

  it.each([
    ['timeout', 'timeout'],
    ['malformed JWKS', 'malformed'],
    ['HTTP 500', 'http500'],
  ] as const)(
    'returns a sanitized 503 for first-load JWKS %s',
    async (_caseName, mode) => {
      await closeApp?.();
      jwksServer!.setResponseMode(mode);
      await startApp({ jwksTimeoutMs: 25 });
      const warn = vi.spyOn(Logger.prototype, 'warn');
      const token = await jwksServer!.sign();

      const response = await identityResponse(
        `Bearer ${token}`,
        'attacker-controlled-id',
      );

      expect(response.status).toBe(503);
      expect(response.body).toEqual(serviceUnavailable);
      expect(jwksServer!.requestCount).toBe(1);
      const correlationId = response.headers['x-correlation-id'];
      expect(correlationId).toMatch(uuidV4);
      expect(correlationId).not.toBe('attacker-controlled-id');
      expect(warn.mock.calls).toEqual([
        [
          {
            category: 'oidc_jwks_dependency_unavailable',
            correlationId,
          },
        ],
      ]);
      const evidence = JSON.stringify({
        body: response.body,
        correlationId,
        event: warn.mock.calls,
      });
      expect(evidence).not.toContain(token);
      expect(evidence).not.toContain(E2E_SUBJECTS.alice);
      expect(evidence).not.toContain(jwksServer!.publicJwk.n);
      expect(evidence).not.toMatch(/JOSE|fetch failed|sensitive resolver/i);
    },
  );

  it('returns a sanitized 503 when the JWKS listener refuses the first key load', async () => {
    await closeApp?.();
    await jwksServer!.stop();
    await startApp({ jwksTimeoutMs: 25 });
    const warn = vi.spyOn(Logger.prototype, 'warn');
    const token = await jwksServer!.sign();

    const response = await identityResponse(
      `Bearer ${token}`,
      'attacker-controlled-id',
    );

    expect(response.status).toBe(503);
    expect(response.body).toEqual(serviceUnavailable);
    expect(jwksServer!.requestCount).toBe(0);
    const correlationId = response.headers['x-correlation-id'];
    expect(correlationId).toMatch(uuidV4);
    expect(correlationId).not.toBe('attacker-controlled-id');
    expect(warn.mock.calls).toEqual([
      [
        {
          category: 'oidc_jwks_dependency_unavailable',
          correlationId,
        },
      ],
    ]);
  });

  it('uses a cached matching key during an outage and refreshes after expiry', async () => {
    await closeApp?.();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2030-01-01T00:00:00.000Z'));
    await startApp({ jwksCacheMaxAgeMs: 100, jwksTimeoutMs: 25 });
    const warn = vi.spyOn(Logger.prototype, 'warn');
    const token = await jwksServer!.sign();

    expect((await identityResponse(`Bearer ${token}`)).status).toBe(200);
    expect(jwksServer!.requestCount).toBe(1);
    expect(warn.mock.calls).toEqual([]);
    jwksServer!.setResponseMode('timeout');

    vi.setSystemTime(new Date('2030-01-01T00:00:00.050Z'));
    expect((await identityResponse(`Bearer ${token}`)).status).toBe(200);
    expect(jwksServer!.requestCount).toBe(1);
    expect(warn.mock.calls).toEqual([]);

    vi.setSystemTime(new Date('2030-01-01T00:00:00.101Z'));
    const afterExpiry = await identityResponse(`Bearer ${token}`);
    expect(afterExpiry.status).toBe(503);
    expect(afterExpiry.body).toEqual(serviceUnavailable);
    expect(jwksServer!.requestCount).toBe(2);
    const correlationId = afterExpiry.headers['x-correlation-id'];
    expect(correlationId).toMatch(uuidV4);
    expect(warn.mock.calls).toEqual([
      [
        {
          category: 'oidc_jwks_dependency_unavailable',
          correlationId,
        },
      ],
    ]);
  });

  it('returns a sanitized 500 for an unexpected verifier sentinel without dependency logging', async () => {
    await closeApp?.();
    const sentinel = new Error('unexpected-sensitive-verifier-sentinel');
    const e2e = await createE2eApp(
      jwksServer!,
      readyDatabaseUrl,
      {},
      {
        verifier: {
          verify: async () => {
            throw sentinel;
          },
        },
      },
    );
    app = e2e.app;
    closeApp = e2e.close;
    const warn = vi.spyOn(Logger.prototype, 'warn');

    const response = await identityResponse('Bearer synthetic-token');

    expect(response.status).toBe(500);
    expect(response.body).toEqual(internalServerError);
    expect(JSON.stringify(response.body)).not.toContain(sentinel.message);
    expect(response.headers['x-correlation-id']).toBeUndefined();
    expect(warn.mock.calls).toEqual([]);
  });

  it('does not refetch a rotated kid during cooldown, then verifies it after refresh', async () => {
    await closeApp?.();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2030-01-01T00:00:00.000Z'));
    await startApp({ jwksCacheMaxAgeMs: 1000, jwksCooldownMs: 200 });
    const original = await jwksServer!.sign();
    const rotatedKey = await jwksServer!.createRotatedKey('rotated-kid');
    const rotated = await jwksServer!.signWith(rotatedKey, E2E_SUBJECTS.alice);

    expect((await identityResponse(`Bearer ${original}`)).status).toBe(200);
    expect(jwksServer!.requestCount).toBe(1);

    vi.setSystemTime(new Date('2030-01-01T00:00:00.050Z'));
    const duringCooldown = await identityResponse(`Bearer ${rotated}`);
    expect(duringCooldown.status).toBe(401);
    expect(duringCooldown.body).toEqual(authenticationRequired);
    expect(jwksServer!.requestCount).toBe(1);

    jwksServer!.publish([jwksServer!.publicJwk, rotatedKey.publicJwk]);
    vi.setSystemTime(new Date('2030-01-01T00:00:00.251Z'));
    const afterCooldown = await identityResponse(`Bearer ${rotated}`);
    expect(afterCooldown.status).toBe(200);
    expect(afterCooldown.body).toEqual({ subject: E2E_SUBJECTS.alice });
    expect(jwksServer!.requestCount).toBe(2);
  });
});
