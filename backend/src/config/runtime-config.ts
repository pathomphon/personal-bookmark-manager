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

// These caps retain normal tenant configurability while preventing durations
// from effectively disabling verification or making JWKS dependencies hang.
const MAX_TOKEN_AGE_SECONDS = 31_536_000;
const MAX_CLOCK_TOLERANCE_SECONDS = 300;
const MAX_JWKS_TIMEOUT_MS = 60_000;
const MAX_JWKS_CACHE_MAX_AGE_MS = 86_400_000;
const MAX_JWKS_COOLDOWN_MS = 300_000;

// This foundation deliberately supports only the asymmetric algorithm proven
// end to end by its public-JWKS verification suite. Expand this set only with
// matching jose/Node runtime and adversarial verification coverage.
const SUPPORTED_OIDC_VERIFICATION_ALGORITHMS: ReadonlySet<string> = new Set([
  'RS256',
]);

export function isSupportedOidcVerificationAlgorithm(
  algorithm: unknown,
): algorithm is string {
  return (
    typeof algorithm === 'string' &&
    SUPPORTED_OIDC_VERIFICATION_ALGORITHMS.has(algorithm)
  );
}

interface DurationRule {
  readonly minimum: number;
  readonly maximum: number;
  readonly defaultValue?: number;
}

function boundedInteger(name: string, rule: DurationRule) {
  const defaultValue = rule.defaultValue;
  const schema = z
    .string()
    .regex(/^\d+$/, `${name} must be a non-negative integer`)
    .transform(Number)
    .refine(Number.isSafeInteger, `${name} must be a safe integer`)
    .refine(
      (value) => value >= rule.minimum && value <= rule.maximum,
      `${name} must be between ${rule.minimum} and ${rule.maximum}`,
    );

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
  OIDC_MAX_TOKEN_AGE_SECONDS: boundedInteger('OIDC_MAX_TOKEN_AGE_SECONDS', {
    minimum: 1,
    maximum: MAX_TOKEN_AGE_SECONDS,
  }),
  OIDC_CLOCK_TOLERANCE_SECONDS: boundedInteger('OIDC_CLOCK_TOLERANCE_SECONDS', {
    minimum: 0,
    maximum: MAX_CLOCK_TOLERANCE_SECONDS,
  }),
  OIDC_JWKS_TIMEOUT_MS: boundedInteger('OIDC_JWKS_TIMEOUT_MS', {
    minimum: 1,
    maximum: MAX_JWKS_TIMEOUT_MS,
    defaultValue: 5000,
  }),
  OIDC_JWKS_CACHE_MAX_AGE_MS: boundedInteger('OIDC_JWKS_CACHE_MAX_AGE_MS', {
    minimum: 1,
    maximum: MAX_JWKS_CACHE_MAX_AGE_MS,
    defaultValue: 600000,
  }),
  OIDC_JWKS_COOLDOWN_MS: boundedInteger('OIDC_JWKS_COOLDOWN_MS', {
    minimum: 0,
    maximum: MAX_JWKS_COOLDOWN_MS,
    defaultValue: 30000,
  }),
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
  if (!value.startsWith('postgresql://')) {
    throw new Error('DATABASE_URL must use the canonical postgresql:// form');
  }

  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL URL');
  }

  if (
    url.protocol !== 'postgresql:' ||
    url.hostname.length === 0 ||
    url.pathname.replace(/^\/+/, '').length === 0
  ) {
    throw new Error(
      'DATABASE_URL must include a PostgreSQL host and database name',
    );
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

  if (name === 'OIDC_ISSUER' && (value.includes('?') || value.includes('#'))) {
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

  const unsupportedAlgorithm = algorithms.find(
    (algorithm) => !isSupportedOidcVerificationAlgorithm(algorithm),
  );
  if (unsupportedAlgorithm !== undefined) {
    throw new Error(
      `OIDC_ALLOWED_ALGORITHMS contains unsupported algorithm ${unsupportedAlgorithm}`,
    );
  }

  return algorithms;
}

export function parseRuntimeConfig(
  input: Record<string, unknown>,
): RuntimeConfig {
  const raw = configSchema.parse(input);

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
