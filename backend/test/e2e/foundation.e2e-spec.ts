import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
