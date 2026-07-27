import {
  HttpException,
  HttpStatus,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { extractBearerToken } from './bearer-token.js';
import type { AuthenticatedRequest, OidcVerifier } from './current-user.js';
import { DependencyUnavailableError } from '../errors/public-errors.js';
import { IS_PUBLIC_ROUTE } from './public-route.js';

export const OIDC_VERIFIER = Symbol('OIDC_VERIFIER');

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

@Injectable()
export class OidcAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: OidcVerifier,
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
      const token = extractBearerToken(request.headers.authorization);
      request.currentUser = await this.verifier.verify(token);
      return true;
    } catch (error) {
      if (error instanceof DependencyUnavailableError) {
        throw new HttpException(
          dependencyUnavailableBody,
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }

      throw new HttpException(
        authenticationRequiredBody,
        HttpStatus.UNAUTHORIZED,
      );
    }
  }
}
