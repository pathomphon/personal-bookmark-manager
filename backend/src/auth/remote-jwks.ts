import { createRemoteJWKSet, customFetch } from 'jose';
import type { FetchImplementation, JWTVerifyGetKey } from 'jose';
import {
  isSupportedOidcVerificationAlgorithm,
  type RuntimeConfig,
} from '../config/runtime-config.js';
import {
  AuthenticationRequiredError,
  DependencyUnavailableError,
} from '../errors/public-errors.js';

export type TrustedKeyResolver = JWTVerifyGetKey;

function errorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return undefined;
  }

  const code = error.code;
  return typeof code === 'string' ? code : undefined;
}

const REMOTE_DEPENDENCY_ERROR_CODES = new Set([
  'ERR_JWKS_TIMEOUT',
  'ERR_JWKS_INVALID',
  'ERR_JWK_INVALID',
  // jose 6.2.4 uses its generic code only for remote non-200 and JSON parse
  // failures in the remote JWKS fetch path.
  'ERR_JOSE_GENERIC',
]);

function isRemoteDependencyError(
  error: unknown,
  protectedAlgorithm: unknown,
): boolean {
  const code = errorCode(error);
  if (code !== undefined && REMOTE_DEPENDENCY_ERROR_CODES.has(code)) {
    return true;
  }
  if (
    code === 'ERR_JOSE_NOT_SUPPORTED' &&
    isSupportedOidcVerificationAlgorithm(protectedAlgorithm)
  ) {
    return true;
  }
  if (error instanceof DOMException && error.name === 'DataError') {
    return true;
  }
  return false;
}

export function wrapTrustedKeyResolver(
  resolver: TrustedKeyResolver,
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

      if (isRemoteDependencyError(error, header.alg)) {
        throw new DependencyUnavailableError();
      }

      throw error;
    }
  };
}

export function createTrustedRemoteJwks(
  config: RuntimeConfig,
  fetchImplementation: FetchImplementation = globalThis.fetch,
): TrustedKeyResolver {
  const dependencyAwareFetch: FetchImplementation = async (url, options) => {
    try {
      return await fetchImplementation(url, options);
    } catch {
      throw new DependencyUnavailableError();
    }
  };

  const resolver = createRemoteJWKSet(new URL(config.oidc.jwksUri), {
    timeoutDuration: config.oidc.jwksTimeoutMs,
    cacheMaxAge: config.oidc.jwksCacheMaxAgeMs,
    cooldownDuration: config.oidc.jwksCooldownMs,
    [customFetch]: dependencyAwareFetch,
  });

  return wrapTrustedKeyResolver(resolver);
}
