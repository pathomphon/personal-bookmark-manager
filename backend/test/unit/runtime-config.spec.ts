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
    'postgresql:bookmark_manager',
    'postgresql:/bookmark_manager',
    'postgresql://',
    'postgresql:///bookmark_manager',
  ])('rejects a non-canonical PostgreSQL URL of %s', (databaseUrl) => {
    expect(() =>
      parseRuntimeConfig(withValue('DATABASE_URL', databaseUrl)),
    ).toThrow();
  });

  it('preserves a canonical PostgreSQL URL with query options exactly', () => {
    const databaseUrl =
      'postgresql://bookmark_test:test@127.0.0.1:55432/bookmark_manager_e2e?application_name=bookmark-api&sslmode=require';

    expect(
      parseRuntimeConfig(withValue('DATABASE_URL', databaseUrl)),
    ).toMatchObject({
      databaseUrl,
    });
  });

  it.each([
    ['OIDC_AUDIENCE', ' '],
    ['OIDC_ALLOWED_ALGORITHMS', ' , '],
  ])('rejects a blank %s value', (key, value) => {
    expect(() => parseRuntimeConfig(withValue(key, value))).toThrow();
  });

  it('accepts the foundation-supported public-JWKS verification algorithm', () => {
    expect(
      parseRuntimeConfig(withValue('OIDC_ALLOWED_ALGORITHMS', 'RS256')).oidc
        .allowedAlgorithms,
    ).toEqual(['RS256']);
  });

  it.each(['HS256', 'none', 'ES256', 'RS512', 'unknown'])(
    'rejects unsupported OIDC verification algorithm %s',
    (algorithm) => {
      expect(() =>
        parseRuntimeConfig(withValue('OIDC_ALLOWED_ALGORITHMS', algorithm)),
      ).toThrow();
    },
  );

  it('rejects a comma list when any OIDC verification algorithm is unsupported', () => {
    expect(() =>
      parseRuntimeConfig(withValue('OIDC_ALLOWED_ALGORITHMS', 'RS256,HS256')),
    ).toThrow();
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
    ['http://127.0.0.1:4100/issuer?'],
    ['http://127.0.0.1:4100/issuer#'],
    ['http://127.0.0.1:4100/issuer?#'],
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

  it.each([
    ['OIDC_MAX_TOKEN_AGE_SECONDS', '31536001'],
    ['OIDC_CLOCK_TOLERANCE_SECONDS', '301'],
    ['OIDC_JWKS_TIMEOUT_MS', '60001'],
    ['OIDC_JWKS_CACHE_MAX_AGE_MS', '86400001'],
    ['OIDC_JWKS_COOLDOWN_MS', '300001'],
  ])('rejects a duration above the documented %s limit', (key, value) => {
    expect(() => parseRuntimeConfig(withValue(key, value))).toThrow();
  });

  it.each([
    ['OIDC_JWKS_TIMEOUT_MS', '0'],
    ['OIDC_JWKS_CACHE_MAX_AGE_MS', '0'],
  ])('rejects a non-positive %s value', (key, value) => {
    expect(() => parseRuntimeConfig(withValue(key, value))).toThrow();
  });
});
