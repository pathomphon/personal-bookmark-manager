import { Logger, Module } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import {
  RUNTIME_CONFIG,
  type RuntimeConfig,
} from '../config/runtime-config.js';
import { OidcAuthGuard, OIDC_VERIFIER } from './oidc-auth.guard.js';
import { JoseOidcVerifier } from './oidc-verifier.js';
import {
  createTrustedRemoteJwks,
  type AuthSecurityLogger,
  type TrustedKeyResolver,
} from './remote-jwks.js';

const TRUSTED_KEY_RESOLVER = Symbol('TRUSTED_KEY_RESOLVER');

function createSecurityLogger(): AuthSecurityLogger {
  const logger = new Logger('OidcAuth');
  return {
    warn: (category) => logger.warn(category),
  };
}

@Module({
  providers: [
    {
      provide: TRUSTED_KEY_RESOLVER,
      inject: [RUNTIME_CONFIG],
      useFactory: (config: RuntimeConfig): TrustedKeyResolver =>
        createTrustedRemoteJwks(config, createSecurityLogger()),
    },
    {
      provide: OIDC_VERIFIER,
      inject: [TRUSTED_KEY_RESOLVER, RUNTIME_CONFIG],
      useFactory: (
        resolver: TrustedKeyResolver,
        config: RuntimeConfig,
      ): JoseOidcVerifier =>
        new JoseOidcVerifier(resolver, {
          issuer: config.oidc.issuer,
          audience: config.oidc.audience,
          allowedAlgorithms: config.oidc.allowedAlgorithms,
          maxTokenAgeSeconds: config.oidc.maxTokenAgeSeconds,
          clockToleranceSeconds: config.oidc.clockToleranceSeconds,
        }),
    },
    {
      provide: APP_GUARD,
      useFactory: (reflector: Reflector, verifier: JoseOidcVerifier) =>
        new OidcAuthGuard(reflector, verifier),
      inject: [Reflector, OIDC_VERIFIER],
    },
  ],
})
export class AuthModule {}
