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
import type { OidcVerifier } from '../../src/auth/current-user.js';
import { OIDC_VERIFIER } from '../../src/auth/oidc-auth.guard.js';

export interface E2eApplication {
  readonly app: INestApplication;
  close(): Promise<void>;
}

export interface E2eOidcTiming {
  readonly jwksTimeoutMs?: number;
  readonly jwksCacheMaxAgeMs?: number;
  readonly jwksCooldownMs?: number;
}

export interface E2eAuthOverrides {
  readonly verifier?: OidcVerifier;
}

export async function createE2eApp(
  jwksServer: LoopbackJwksServer,
  databaseUrl: string,
  timing: E2eOidcTiming = {},
  authOverrides: E2eAuthOverrides = {},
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
      // Short values are injected only for E2E cache/cooldown boundaries.
      jwksTimeoutMs: timing.jwksTimeoutMs ?? 1000,
      jwksCacheMaxAgeMs: timing.jwksCacheMaxAgeMs ?? 1000,
      jwksCooldownMs: timing.jwksCooldownMs ?? 0,
    },
  };

  const moduleBuilder = Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(RUNTIME_CONFIG)
    .useValue(runtimeConfig);
  if (authOverrides.verifier !== undefined) {
    moduleBuilder
      .overrideProvider(OIDC_VERIFIER)
      .useValue(authOverrides.verifier);
  }
  const moduleRef = await moduleBuilder.compile();
  const app = moduleRef.createNestApplication({ logger: false });
  await app.listen(0, '127.0.0.1');

  return {
    app,
    close: async () => app.close(),
  };
}
