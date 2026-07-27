import { jwtVerify } from 'jose';
import type { TrustedKeyResolver } from './remote-jwks.js';
import type { CurrentUser, OidcVerifier } from './current-user.js';
import {
  AuthenticationRequiredError,
  DependencyUnavailableError,
} from '../errors/public-errors.js';

export interface OidcVerificationConfig {
  readonly issuer: string;
  readonly audience: string;
  readonly allowedAlgorithms: readonly string[];
  readonly maxTokenAgeSeconds: number;
  readonly clockToleranceSeconds: number;
}

const CREDENTIAL_ERROR_CODES = new Set([
  'ERR_JWT_CLAIM_VALIDATION_FAILED',
  'ERR_JWT_EXPIRED',
  'ERR_JWT_INVALID',
  'ERR_JWS_INVALID',
  'ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
  'ERR_JOSE_ALG_NOT_ALLOWED',
  'ERR_JOSE_NOT_SUPPORTED',
]);

function isCredentialVerificationError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return false;
  }
  return (
    typeof error.code === 'string' && CREDENTIAL_ERROR_CODES.has(error.code)
  );
}

export class JoseOidcVerifier implements OidcVerifier {
  constructor(
    private readonly resolver: TrustedKeyResolver,
    private readonly config: OidcVerificationConfig,
  ) {}

  async verify(token: string): Promise<CurrentUser> {
    try {
      const { payload } = await jwtVerify(token, this.resolver, {
        algorithms: [...this.config.allowedAlgorithms],
        issuer: this.config.issuer,
        audience: this.config.audience,
        requiredClaims: ['exp', 'iat', 'sub'],
        maxTokenAge: this.config.maxTokenAgeSeconds,
        clockTolerance: this.config.clockToleranceSeconds,
      });

      if (
        typeof payload.exp !== 'number' ||
        typeof payload.iat !== 'number' ||
        typeof payload.sub !== 'string' ||
        payload.sub.length === 0
      ) {
        throw new AuthenticationRequiredError();
      }

      return { subject: payload.sub };
    } catch (error) {
      if (
        error instanceof AuthenticationRequiredError ||
        error instanceof DependencyUnavailableError
      ) {
        throw error;
      }

      if (isCredentialVerificationError(error)) {
        throw new AuthenticationRequiredError();
      }

      throw error;
    }
  }
}
