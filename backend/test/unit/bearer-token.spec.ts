import { describe, expect, it } from 'vitest';
import { extractBearerToken } from '../../src/auth/bearer-token.js';
import { AuthenticationRequiredError } from '../../src/errors/public-errors.js';

describe('extractBearerToken', () => {
  it.each([
    ['Bearer compact.jwt.value', 'compact.jwt.value'],
    ['bearer compact.jwt.value', 'compact.jwt.value'],
    ['BEARER compact.jwt.value', 'compact.jwt.value'],
  ])(
    'accepts exactly one case-insensitive Bearer credential',
    (value, expected) => {
      expect(extractBearerToken(value)).toBe(expected);
    },
  );

  it.each<string | string[] | undefined>([
    undefined,
    'Basic credentials',
    'Bearer',
    'Bearer ',
    'Bearer one two',
    'Bearer one\ttwo',
    'Bearer one\n',
    'Bearer one, Bearer two',
    'Bearer one,two',
    ['Bearer one'],
    ['Bearer one', 'Bearer two'],
  ])(
    'rejects malformed or multiple authorization values uniformly',
    (value) => {
      expect(() => extractBearerToken(value)).toThrow(
        AuthenticationRequiredError,
      );
    },
  );
});
