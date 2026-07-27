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
  type TrustedKeyResolver,
} from './remote-jwks.js';
import type {
  AuthDependencyEvent,
  AuthDependencyLogger,
} from './oidc-auth.guard.js';

const TRUSTED_KEY_RESOLVER = Symbol('TRUSTED_KEY_RESOLVER');
const AUTH_DEPENDENCY_LOGGER = Symbol('AUTH_DEPENDENCY_LOGGER');

function createSecurityLogger(): AuthDependencyLogger {
  const logger = new Logger('OidcAuth');
  return {
    warn: (event: AuthDependencyEvent) => logger.warn(event),
  };
}

@Module({
  providers: [
    {
      provide: AUTH_DEPENDENCY_LOGGER,
      useFactory: createSecurityLogger,
    },
    {
      provide: TRUSTED_KEY_RESOLVER,
      inject: [RUNTIME_CONFIG],
      useFactory: (config: RuntimeConfig): TrustedKeyResolver =>
        createTrustedRemoteJwks(config),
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
      useFactory: (
        reflector: Reflector,
        verifier: JoseOidcVerifier,
        logger: AuthDependencyLogger,
      ) => new OidcAuthGuard(reflector, verifier, logger),
      inject: [Reflector, OIDC_VERIFIER, AUTH_DEPENDENCY_LOGGER],
    },
  ],
})
export class AuthModule {}
