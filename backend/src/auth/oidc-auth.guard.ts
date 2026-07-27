import {
  HttpException,
  HttpStatus,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { randomUUID } from 'node:crypto';
import { extractBearerToken } from './bearer-token.js';
import type { AuthenticatedRequest, OidcVerifier } from './current-user.js';
import {
  AuthenticationRequiredError,
  DependencyUnavailableError,
} from '../errors/public-errors.js';
import { IS_PUBLIC_ROUTE } from './public-route.js';

export const OIDC_VERIFIER = Symbol('OIDC_VERIFIER');

export interface AuthDependencyEvent {
  readonly category: 'oidc_jwks_dependency_unavailable';
  readonly correlationId: string;
}

export interface AuthDependencyLogger {
  warn(event: AuthDependencyEvent): void;
}

const authenticationRequiredBody = {
  statusCode: HttpStatus.UNAUTHORIZED,
  code: 'AUTHENTICATION_REQUIRED',
  message: 'Authentication required',
} as const;

const dependencyUnavailableBody = {
  statusCode: HttpStatus.SERVICE_UNAVAILABLE,
  code: 'SERVICE_UNAVAILABLE',
  message: 'Service temporarily unavailable',
} as const;

function extractRequestBearerToken(request: AuthenticatedRequest): string {
  if (request.headersDistinct !== undefined) {
    const values = request.headersDistinct.authorization;
    if (!Array.isArray(values) || values.length !== 1) {
      return extractBearerToken(undefined);
    }

    return extractBearerToken(values[0]);
  }

  return extractBearerToken(request.headers.authorization);
}

@Injectable()
export class OidcAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: OidcVerifier,
    private readonly dependencyLogger: AuthDependencyLogger,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (
      this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_ROUTE, [
        context.getHandler(),
        context.getClass(),
      ]) === true
    ) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    try {
      const token = extractRequestBearerToken(request);
      request.currentUser = await this.verifier.verify(token);
      return true;
    } catch (error) {
      if (error instanceof DependencyUnavailableError) {
        const correlationId = randomUUID();
        this.dependencyLogger.warn({
          category: 'oidc_jwks_dependency_unavailable',
          correlationId,
        });
        request.res?.setHeader('X-Correlation-Id', correlationId);
        throw new HttpException(
          dependencyUnavailableBody,
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }

      if (!(error instanceof AuthenticationRequiredError)) {
        throw error;
      }

      throw new HttpException(
        authenticationRequiredBody,
        HttpStatus.UNAUTHORIZED,
      );
    }
  }
}
