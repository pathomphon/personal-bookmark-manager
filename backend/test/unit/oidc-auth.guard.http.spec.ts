import { Controller, Get, Module, type INestApplication } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { AddressInfo } from 'node:net';
import { createConnection } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type { OidcVerifier } from '../../src/auth/current-user.js';
import { OidcAuthGuard } from '../../src/auth/oidc-auth.guard.js';

@Controller('guard-boundary')
class GuardBoundaryController {
  @Get()
  get(): { ok: true } {
    return { ok: true };
  }
}

function testModule(verifier: OidcVerifier) {
  @Module({
    controllers: [GuardBoundaryController],
    providers: [
      Reflector,
      {
        provide: APP_GUARD,
        useFactory: (reflector: Reflector) =>
          new OidcAuthGuard(reflector, verifier, { warn: () => undefined }),
        inject: [Reflector],
      },
    ],
  })
  class GuardBoundaryModule {}

  return GuardBoundaryModule;
}

async function startGuardBoundaryApp(
  verifier: OidcVerifier,
): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [testModule(verifier)],
  }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  await app.listen(0, '127.0.0.1');
  return app;
}

async function rawGet(
  app: INestApplication,
  authorizationLines: readonly string[],
): Promise<{ statusCode: number; body: string }> {
  const address = app.getHttpServer().address() as AddressInfo;

  return new Promise((resolve, reject) => {
    const socket = createConnection({ host: '127.0.0.1', port: address.port });
    let response = '';
    socket.setEncoding('utf8');
    socket.once('error', reject);
    socket.on('data', (chunk: string) => {
      response += chunk;
    });
    socket.on('end', () => {
      const [head, body = ''] = response.split('\r\n\r\n', 2);
      const statusCode = Number(head?.split(' ')[1]);
      resolve({ statusCode, body });
    });
    socket.on('connect', () => {
      socket.end(
        [
          'GET /guard-boundary HTTP/1.1',
          'Host: 127.0.0.1',
          'Connection: close',
          ...authorizationLines,
          '',
          '',
        ].join('\r\n'),
      );
    });
  });
}

describe('OidcAuthGuard HTTP boundary', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('rejects two separate Authorization header lines uniformly', async () => {
    app = await startGuardBoundaryApp({
      verify: async () => ({ subject: 'should-not-authorize' }),
    });

    await expect(
      rawGet(app, [
        'Authorization: Bearer first.token',
        'Authorization: Bearer second.token',
      ]),
    ).resolves.toEqual({
      statusCode: 401,
      body: '{"statusCode":401,"code":"AUTHENTICATION_REQUIRED","message":"Authentication required"}',
    });
  });

  it('uses Nest standard 500 output without internal error text', async () => {
    app = await startGuardBoundaryApp({
      verify: async () => {
        throw new Error('internal-only detail');
      },
    });

    const response = await rawGet(app, ['Authorization: Bearer token']);

    expect(response.statusCode).toBe(500);
    expect(response.body).toBe(
      '{"statusCode":500,"message":"Internal server error"}',
    );
    expect(response.body).not.toContain('internal-only detail');
  });
});
