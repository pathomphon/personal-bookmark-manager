import { AuthenticationRequiredError } from '../errors/public-errors.js';

export function extractBearerToken(
  value: string | string[] | undefined,
): string {
  if (typeof value !== 'string' || value.includes(',')) {
    throw new AuthenticationRequiredError();
  }

  const segments = value.split(' ');
  if (
    segments.length !== 2 ||
    !/^Bearer$/i.test(segments[0] ?? '') ||
    !/^[^\s,]+$/.test(segments[1] ?? '')
  ) {
    throw new AuthenticationRequiredError();
  }

  return segments[1] as string;
}
