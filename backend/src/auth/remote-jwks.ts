import { createRemoteJWKSet } from 'jose';
import type { JWTVerifyGetKey } from 'jose';
import type { RuntimeConfig } from '../config/runtime-config.js';
import {
  AuthenticationRequiredError,
  DependencyUnavailableError,
} from '../errors/public-errors.js';

export type TrustedKeyResolver = JWTVerifyGetKey;

export interface AuthSecurityLogger {
  warn(category: 'oidc_jwks_dependency_unavailable'): void;
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return undefined;
  }

  const code = error.code;
  return typeof code === 'string' ? code : undefined;
}

export function wrapTrustedKeyResolver(
  resolver: TrustedKeyResolver,
  logger: AuthSecurityLogger,
): TrustedKeyResolver {
  return async (header, token) => {
    if (typeof header.kid !== 'string' || header.kid.trim().length === 0) {
      throw new AuthenticationRequiredError();
    }

    try {
      return await resolver(header, token);
    } catch (error) {
      if (
        errorCode(error) === 'ERR_JWKS_NO_MATCHING_KEY' ||
        errorCode(error) === 'ERR_JWKS_MULTIPLE_MATCHING_KEYS'
      ) {
        throw new AuthenticationRequiredError();
      }

      logger.warn('oidc_jwks_dependency_unavailable');
      throw new DependencyUnavailableError();
    }
  };
}

export function createTrustedRemoteJwks(
  config: RuntimeConfig,
  logger: AuthSecurityLogger,
): TrustedKeyResolver {
  const resolver = createRemoteJWKSet(new URL(config.oidc.jwksUri), {
    timeoutDuration: config.oidc.jwksTimeoutMs,
    cacheMaxAge: config.oidc.jwksCacheMaxAgeMs,
    cooldownDuration: config.oidc.jwksCooldownMs,
  });

  return wrapTrustedKeyResolver(resolver, logger);
}
