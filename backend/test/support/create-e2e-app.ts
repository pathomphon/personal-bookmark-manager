import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module.js';
import {
  RUNTIME_CONFIG,
  type RuntimeConfig,
} from '../../src/config/runtime-config.js';
import {
  E2E_OIDC_AUDIENCE,
  E2E_OIDC_ISSUER,
  LoopbackJwksServer,
} from './jwks-server.js';

export interface E2eApplication {
  readonly app: INestApplication;
  close(): Promise<void>;
}

export async function createE2eApp(
  jwksServer: LoopbackJwksServer,
  databaseUrl: string,
): Promise<E2eApplication> {
  const runtimeConfig: RuntimeConfig = {
    nodeEnv: 'test',
    databaseUrl,
    oidc: {
      issuer: E2E_OIDC_ISSUER,
      audience: E2E_OIDC_AUDIENCE,
      jwksUri: jwksServer.jwksUri,
      allowedAlgorithms: ['RS256'],
      maxTokenAgeSeconds: 300,
      clockToleranceSeconds: 0,
      jwksTimeoutMs: 1000,
      jwksCacheMaxAgeMs: 1000,
      jwksCooldownMs: 0,
    },
  };

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(RUNTIME_CONFIG)
    .useValue(runtimeConfig)
    .compile();
  const app = moduleRef.createNestApplication({ logger: false });
  await app.listen(0, '127.0.0.1');

  return {
    app,
    close: async () => app.close(),
  };
}
