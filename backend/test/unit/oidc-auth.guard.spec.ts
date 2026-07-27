import { HttpException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { Request } from 'express';
import {
  AuthenticationRequiredError,
  DependencyUnavailableError,
} from '../../src/errors/public-errors.js';
import type {
  AuthenticatedRequest,
  OidcVerifier,
} from '../../src/auth/current-user.js';
import { OidcAuthGuard } from '../../src/auth/oidc-auth.guard.js';

function contextFor(request: AuthenticatedRequest): ExecutionContext {
  return {
    getHandler: () => contextFor,
    getClass: () => class ProtectedRoute {},
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function reflector(publicRoute: boolean): Reflector {
  return {
    getAllAndOverride: () => publicRoute,
  } as unknown as Reflector;
}

function verifierThat(verify: OidcVerifier['verify']): OidcVerifier {
  return { verify };
}

describe('OidcAuthGuard', () => {
  it('bypasses an explicitly public route only', async () => {
    const request = { headers: {} } as AuthenticatedRequest;
    const guard = new OidcAuthGuard(
      reflector(true),
      verifierThat(async () => ({ subject: 'not-used' })),
    );

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
  });

  it('overwrites request identity exclusively with the verified subject', async () => {
    const request = {
      headers: {
        authorization: 'Bearer signed.access.token',
        'x-user-id': 'mallory',
      },
      query: { subject: 'mallory' },
      body: { user: { subject: 'mallory' } },
      currentUser: { subject: 'mallory' },
    } as unknown as AuthenticatedRequest;
    const guard = new OidcAuthGuard(
      reflector(false),
      verifierThat(async () => ({ subject: 'alice' })),
    );

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(request.currentUser).toEqual({ subject: 'alice' });
  });

  it('uses the single Node headersDistinct authorization value over headers', async () => {
    const request = {
      headers: { authorization: 'Bearer ignored' },
      headersDistinct: { authorization: ['Bearer distinct'] },
    } as unknown as AuthenticatedRequest;
    const guard = new OidcAuthGuard(
      reflector(false),
      verifierThat(async (token) => ({
        subject: token === 'distinct' ? 'alice' : 'mallory',
      })),
    );

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(request.currentUser).toEqual({ subject: 'alice' });
  });

  it('keeps the Express request surface alongside currentUser', () => {
    const request = {} as AuthenticatedRequest;
    const expressRequest = request as Request;

    expectTypeOf(expressRequest.hostname).toEqualTypeOf<string>();
    expectTypeOf(request.currentUser).toEqualTypeOf<
      { readonly subject: string } | undefined
    >();
  });

  it('maps every credential failure to the uniform 401 response', async () => {
    const request = {
      headers: { authorization: 'Bearer token' },
    } as AuthenticatedRequest;
    const guard = new OidcAuthGuard(
      reflector(false),
      verifierThat(async () => {
        throw new AuthenticationRequiredError();
      }),
    );

    await expect(guard.canActivate(contextFor(request))).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof HttpException &&
        error.getStatus() === 401 &&
        JSON.stringify(error.getResponse()) ===
          JSON.stringify({
            statusCode: 401,
            code: 'AUTHENTICATION_REQUIRED',
            message: 'Authentication required',
          }),
    );
  });

  it('maps trusted JWKS dependency failure to the uniform 503 response', async () => {
    const request = {
      headers: { authorization: 'Bearer token' },
    } as AuthenticatedRequest;
    const guard = new OidcAuthGuard(
      reflector(false),
      verifierThat(async () => {
        throw new DependencyUnavailableError();
      }),
    );

    await expect(guard.canActivate(contextFor(request))).rejects.toSatisfy(
      (error: unknown) =>
        error instanceof HttpException &&
        error.getStatus() === 503 &&
        JSON.stringify(error.getResponse()) ===
          JSON.stringify({
            statusCode: 503,
            code: 'SERVICE_UNAVAILABLE',
            message: 'Service temporarily unavailable',
          }),
    );
  });

  it('rethows unknown errors for Nest standard 500 handling', async () => {
    const internalError = new Error('internal-only detail');
    const request = {
      headers: { authorization: 'Bearer token' },
    } as AuthenticatedRequest;
    const guard = new OidcAuthGuard(
      reflector(false),
      verifierThat(async () => {
        throw internalError;
      }),
    );

    await expect(guard.canActivate(contextFor(request))).rejects.toBe(
      internalError,
    );
  });
});
