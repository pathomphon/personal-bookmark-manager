import { createRemoteJWKSet } from 'jose';
import type { JWTVerifyGetKey } from 'jose';
import type { RuntimeConfig } from '../config/runtime-config.js';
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
  'ERR_JOSE_NOT_SUPPORTED',
  // jose 6.2.4 uses its generic code only for remote non-200 and JSON parse
  // failures in the remote JWKS fetch path.
  'ERR_JOSE_GENERIC',
]);

const NODE_NETWORK_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_SOCKET',
]);

function containsRecognizedNetworkCode(error: unknown, depth = 0): boolean {
  if (depth > 3 || typeof error !== 'object' || error === null) return false;
  const code = errorCode(error);
  if (code !== undefined && NODE_NETWORK_ERROR_CODES.has(code)) return true;
  if (
    'cause' in error &&
    containsRecognizedNetworkCode(error.cause, depth + 1)
  ) {
    return true;
  }
  if (
    'errors' in error &&
    Array.isArray(error.errors) &&
    error.errors.some((item) => containsRecognizedNetworkCode(item, depth + 1))
  ) {
    return true;
  }
  return false;
}

function isRemoteDependencyError(error: unknown): boolean {
  const code = errorCode(error);
  if (code !== undefined && REMOTE_DEPENDENCY_ERROR_CODES.has(code)) {
    return true;
  }
  if (error instanceof DOMException && error.name === 'DataError') {
    return true;
  }
  return error instanceof TypeError && containsRecognizedNetworkCode(error);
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

      if (isRemoteDependencyError(error)) {
        throw new DependencyUnavailableError();
      }

      throw error;
    }
  };
}

export function createTrustedRemoteJwks(
  config: RuntimeConfig,
): TrustedKeyResolver {
  const resolver = createRemoteJWKSet(new URL(config.oidc.jwksUri), {
    timeoutDuration: config.oidc.jwksTimeoutMs,
    cacheMaxAge: config.oidc.jwksCacheMaxAgeMs,
    cooldownDuration: config.oidc.jwksCooldownMs,
  });

  return wrapTrustedKeyResolver(resolver);
}
