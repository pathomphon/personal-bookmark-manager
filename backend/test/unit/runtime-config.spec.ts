import { describe, expect, it } from 'vitest';
import { parseRuntimeConfig } from '../../src/config/runtime-config.js';

const valid = {
  NODE_ENV: 'test',
  DATABASE_URL:
    'postgresql://bookmark_test:test@127.0.0.1:55432/bookmark_manager_e2e',
  OIDC_ISSUER: 'http://127.0.0.1:4100/',
  OIDC_AUDIENCE: 'bookmark-api',
  OIDC_JWKS_URI: 'http://127.0.0.1:4100/jwks',
  OIDC_ALLOWED_ALGORITHMS: 'RS256',
  OIDC_MAX_TOKEN_AGE_SECONDS: '3600',
  OIDC_CLOCK_TOLERANCE_SECONDS: '5',
};

function withValue(key: string, value: unknown): Record<string, unknown> {
  return { ...valid, [key]: value };
}

describe('parseRuntimeConfig', () => {
  it('parses a valid test environment and applies finite JWKS defaults', () => {
    expect(parseRuntimeConfig(valid)).toEqual({
      nodeEnv: 'test',
      databaseUrl:
        'postgresql://bookmark_test:test@127.0.0.1:55432/bookmark_manager_e2e',
      oidc: {
        issuer: 'http://127.0.0.1:4100/',
        audience: 'bookmark-api',
        jwksUri: 'http://127.0.0.1:4100/jwks',
        allowedAlgorithms: ['RS256'],
        maxTokenAgeSeconds: 3600,
        clockToleranceSeconds: 5,
        jwksTimeoutMs: 5000,
        jwksCacheMaxAgeMs: 600000,
        jwksCooldownMs: 30000,
      },
    });
  });

  it.each([
    'NODE_ENV',
    'DATABASE_URL',
    'OIDC_ISSUER',
    'OIDC_AUDIENCE',
    'OIDC_JWKS_URI',
    'OIDC_ALLOWED_ALGORITHMS',
    'OIDC_MAX_TOKEN_AGE_SECONDS',
    'OIDC_CLOCK_TOLERANCE_SECONDS',
  ])('rejects a missing required %s value', (key) => {
    expect(() => parseRuntimeConfig(withValue(key, undefined))).toThrow();
  });

  it('rejects unsupported NODE_ENV values', () => {
    expect(() =>
      parseRuntimeConfig(withValue('NODE_ENV', 'staging')),
    ).toThrow();
  });

  it('rejects a non-PostgreSQL database URL', () => {
    expect(() =>
      parseRuntimeConfig(
        withValue('DATABASE_URL', 'mysql://localhost/bookmarks'),
      ),
    ).toThrow();
  });

  it.each([
    ['OIDC_AUDIENCE', ' '],
    ['OIDC_ALLOWED_ALGORITHMS', ' , '],
  ])('rejects a blank %s value', (key, value) => {
    expect(() => parseRuntimeConfig(withValue(key, value))).toThrow();
  });

  it.each(['OIDC_ISSUER', 'OIDC_JWKS_URI'])(
    'rejects an HTTP %s in production',
    (key) => {
      expect(() =>
        parseRuntimeConfig({
          ...withValue('NODE_ENV', 'production'),
          [key]: 'http://127.0.0.1:4100/oidc',
        }),
      ).toThrow();
    },
  );

  it.each(['OIDC_ISSUER', 'OIDC_JWKS_URI'])(
    'rejects a non-loopback HTTP %s outside production',
    (key) => {
      expect(() =>
        parseRuntimeConfig(withValue(key, 'http://oidc.example.test/oidc')),
      ).toThrow();
    },
  );

  it.each([
    ['http://127.0.0.1:4100/issuer?tenant=bookmark'],
    ['http://127.0.0.1:4100/issuer#fragment'],
  ])('rejects an issuer with a query or fragment', (issuer) => {
    expect(() =>
      parseRuntimeConfig(withValue('OIDC_ISSUER', issuer)),
    ).toThrow();
  });

  it('preserves an issuer trailing slash exactly', () => {
    expect(parseRuntimeConfig(valid).oidc.issuer).toBe(
      'http://127.0.0.1:4100/',
    );
    expect(
      parseRuntimeConfig(withValue('OIDC_ISSUER', 'http://127.0.0.1:4100')),
    ).toMatchObject({
      oidc: { issuer: 'http://127.0.0.1:4100' },
    });
  });

  it.each([
    ['OIDC_MAX_TOKEN_AGE_SECONDS', '0'],
    ['OIDC_MAX_TOKEN_AGE_SECONDS', '-1'],
    ['OIDC_CLOCK_TOLERANCE_SECONDS', '-1'],
  ])('rejects an invalid %s value of %s', (key, value) => {
    expect(() => parseRuntimeConfig(withValue(key, value))).toThrow();
  });
});
