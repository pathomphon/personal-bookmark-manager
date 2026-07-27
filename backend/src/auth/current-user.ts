import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

export interface CurrentUser {
  readonly subject: string;
}

export interface AuthenticatedRequest extends Request {
  currentUser?: CurrentUser;
}

export interface OidcVerifier {
  verify(token: string): Promise<CurrentUser>;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): CurrentUser | undefined => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    return request.currentUser;
  },
);
