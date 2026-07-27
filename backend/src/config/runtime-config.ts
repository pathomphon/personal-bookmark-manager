import { z } from 'zod';

export interface RuntimeConfig {
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly databaseUrl: string;
  readonly oidc: {
    readonly issuer: string;
    readonly audience: string;
    readonly jwksUri: string;
    readonly allowedAlgorithms: readonly string[];
    readonly maxTokenAgeSeconds: number;
    readonly clockToleranceSeconds: number;
    readonly jwksTimeoutMs: number;
    readonly jwksCacheMaxAgeMs: number;
    readonly jwksCooldownMs: number;
  };
}

export const RUNTIME_CONFIG = Symbol('RUNTIME_CONFIG');

const requiredText = z.string().refine((value) => value.trim().length > 0, {
  message: 'must not be blank',
});

function nonNegativeInteger(name: string, defaultValue?: number) {
  const schema = z
    .string()
    .regex(/^\d+$/, `${name} must be a non-negative integer`)
    .transform(Number)
    .refine(Number.isSafeInteger, `${name} must be a safe integer`);

  return defaultValue === undefined
    ? schema
    : schema.optional().transform((value) => value ?? defaultValue);
}

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  DATABASE_URL: requiredText,
  OIDC_ISSUER: requiredText,
  OIDC_AUDIENCE: requiredText,
  OIDC_JWKS_URI: requiredText,
  OIDC_ALLOWED_ALGORITHMS: requiredText,
  OIDC_MAX_TOKEN_AGE_SECONDS: nonNegativeInteger('OIDC_MAX_TOKEN_AGE_SECONDS'),
  OIDC_CLOCK_TOLERANCE_SECONDS: nonNegativeInteger(
    'OIDC_CLOCK_TOLERANCE_SECONDS',
  ),
  OIDC_JWKS_TIMEOUT_MS: nonNegativeInteger('OIDC_JWKS_TIMEOUT_MS', 5000),
  OIDC_JWKS_CACHE_MAX_AGE_MS: nonNegativeInteger(
    'OIDC_JWKS_CACHE_MAX_AGE_MS',
    600000,
  ),
  OIDC_JWKS_COOLDOWN_MS: nonNegativeInteger('OIDC_JWKS_COOLDOWN_MS', 30000),
});

function isLoopbackHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    normalized === 'localhost' ||
    normalized === '::1' ||
    normalized === '[::1]' ||
    /^127(?:\.\d{1,3}){3}$/.test(normalized)
  );
}

function parsePostgresUrl(value: string): string {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL URL');
  }

  if (url.protocol !== 'postgresql:') {
    throw new Error('DATABASE_URL must use the postgresql protocol');
  }

  return value;
}

function parseOidcUrl(
  value: string,
  name: 'OIDC_ISSUER' | 'OIDC_JWKS_URI',
  nodeEnv: RuntimeConfig['nodeEnv'],
): string {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid URL`);
  }

  const acceptsHttp = nodeEnv !== 'production' && isLoopbackHost(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && acceptsHttp)) {
    throw new Error(
      `${name} must use HTTPS, except for loopback HTTP in development or test`,
    );
  }

  if (
    name === 'OIDC_ISSUER' &&
    (url.search.length > 0 || url.hash.length > 0)
  ) {
    throw new Error('OIDC_ISSUER must not include a query or fragment');
  }

  return value;
}

function parseAllowedAlgorithms(value: string): readonly string[] {
  const algorithms = value.split(',');
  if (algorithms.some((algorithm) => algorithm.trim().length === 0)) {
    throw new Error(
      'OIDC_ALLOWED_ALGORITHMS must contain at least one non-blank algorithm',
    );
  }

  if (algorithms.some((algorithm) => algorithm !== algorithm.trim())) {
    throw new Error(
      'OIDC_ALLOWED_ALGORITHMS must not contain surrounding whitespace',
    );
  }

  return algorithms;
}

export function parseRuntimeConfig(
  input: Record<string, unknown>,
): RuntimeConfig {
  const raw = configSchema.parse(input);

  if (raw.OIDC_MAX_TOKEN_AGE_SECONDS <= 0) {
    throw new Error('OIDC_MAX_TOKEN_AGE_SECONDS must be positive');
  }

  return {
    nodeEnv: raw.NODE_ENV,
    databaseUrl: parsePostgresUrl(raw.DATABASE_URL),
    oidc: {
      issuer: parseOidcUrl(raw.OIDC_ISSUER, 'OIDC_ISSUER', raw.NODE_ENV),
      audience: raw.OIDC_AUDIENCE,
      jwksUri: parseOidcUrl(raw.OIDC_JWKS_URI, 'OIDC_JWKS_URI', raw.NODE_ENV),
      allowedAlgorithms: parseAllowedAlgorithms(raw.OIDC_ALLOWED_ALGORITHMS),
      maxTokenAgeSeconds: raw.OIDC_MAX_TOKEN_AGE_SECONDS,
      clockToleranceSeconds: raw.OIDC_CLOCK_TOLERANCE_SECONDS,
      jwksTimeoutMs: raw.OIDC_JWKS_TIMEOUT_MS,
      jwksCacheMaxAgeMs: raw.OIDC_JWKS_CACHE_MAX_AGE_MS,
      jwksCooldownMs: raw.OIDC_JWKS_COOLDOWN_MS,
    },
  };
}
