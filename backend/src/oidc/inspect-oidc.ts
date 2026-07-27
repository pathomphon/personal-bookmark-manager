import { decodeJwt, decodeProtectedHeader } from 'jose';
import { fileURLToPath } from 'node:url';
import type { OidcVerifier } from '../auth/current-user.js';
import { JoseOidcVerifier } from '../auth/oidc-verifier.js';
import { createTrustedRemoteJwks } from '../auth/remote-jwks.js';
import {
  parseRuntimeConfig,
  type RuntimeConfig,
} from '../config/runtime-config.js';

export interface OidcInspectionReport {
  readonly observedAt: string;
  readonly discovery: {
    readonly issuerMatches: boolean;
    readonly authorizationEndpointPresent: boolean;
    readonly tokenEndpointPresent: boolean;
    readonly jwksUriMatches: boolean;
    readonly responseTypesSupported: readonly string[];
    readonly codeChallengeMethodsSupported: readonly string[];
    readonly idTokenSigningAlgorithms: readonly string[];
  };
  readonly jwks: {
    readonly retrieval: 'success' | 'failed';
    readonly keys: ReadonlyArray<{ kid?: string; kty: string; alg?: string }>;
  };
  readonly accessToken: {
    readonly status: 'verified' | 'failed' | 'not-run';
    readonly header?: {
      readonly typ?: string;
      readonly alg?: string;
      readonly kidPresent: boolean;
    };
    readonly claims?: {
      readonly issuerMatches: boolean;
      readonly audienceMatches: boolean;
      readonly expNumeric: boolean;
      readonly nbf: 'numeric' | 'absent' | 'invalid';
      readonly iatNumeric: boolean;
      readonly subjectNonEmpty: boolean;
    };
  };
}

export interface OidcInspectionDependencies {
  readonly fetch?: typeof globalThis.fetch;
  readonly now?: () => Date;
  readonly verifier?: OidcVerifier;
}

interface JsonResponse {
  readonly ok: boolean;
  json(): Promise<unknown>;
}

interface VerifiedTokenObservation {
  readonly status: 'verified';
  readonly header: {
    readonly typ?: string;
    readonly alg?: string;
    readonly kidPresent: boolean;
  };
  readonly claims: {
    readonly issuerMatches: boolean;
    readonly audienceMatches: boolean;
    readonly expNumeric: boolean;
    readonly nbf: 'numeric' | 'absent' | 'invalid';
    readonly iatNumeric: boolean;
    readonly subjectNonEmpty: boolean;
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function strings(value: unknown): readonly string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];
}

function present(value: unknown): boolean {
  return typeof value === 'string' && value.length > 0;
}

function discoveryUrl(issuer: string): URL {
  const url = new URL(issuer);
  url.pathname = `${url.pathname.endsWith('/') ? url.pathname : `${url.pathname}/`}.well-known/openid-configuration`;
  return url;
}

async function fetchJson(
  url: URL,
  timeoutMs: number,
  fetchFn: typeof globalThis.fetch,
): Promise<unknown | undefined> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = (await fetchFn(url, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: controller.signal,
    })) as JsonResponse;
    if (!response.ok) return undefined;
    return await response.json();
  } catch {
    return undefined;
  } finally {
    clearTimeout(timeout);
  }
}

function inspectDiscovery(
  document: unknown,
  config: RuntimeConfig,
): OidcInspectionReport['discovery'] {
  const discovery = isRecord(document) ? document : {};
  return {
    issuerMatches: discovery.issuer === config.oidc.issuer,
    authorizationEndpointPresent: present(discovery.authorization_endpoint),
    tokenEndpointPresent: present(discovery.token_endpoint),
    jwksUriMatches: discovery.jwks_uri === config.oidc.jwksUri,
    responseTypesSupported: strings(discovery.response_types_supported),
    codeChallengeMethodsSupported: strings(
      discovery.code_challenge_methods_supported,
    ),
    idTokenSigningAlgorithms: strings(
      discovery.id_token_signing_alg_values_supported,
    ),
  };
}

function inspectJwks(document: unknown): OidcInspectionReport['jwks'] {
  if (!isRecord(document) || !Array.isArray(document.keys)) {
    return { retrieval: 'failed', keys: [] };
  }

  const keys = document.keys.flatMap((key) => {
    if (!isRecord(key) || typeof key.kty !== 'string') return [];
    const summary: { kid?: string; kty: string; alg?: string } = {
      kty: key.kty,
    };
    if (typeof key.kid === 'string') summary.kid = key.kid;
    if (typeof key.alg === 'string') summary.alg = key.alg;
    return [summary];
  });

  return { retrieval: 'success', keys };
}

function productionVerifier(config: RuntimeConfig): OidcVerifier {
  return new JoseOidcVerifier(
    createTrustedRemoteJwks(config, { warn: () => undefined }),
    config.oidc,
  );
}

function inspectVerifiedToken(
  token: string,
  config: RuntimeConfig,
): VerifiedTokenObservation {
  const header = decodeProtectedHeader(token);
  const claims = decodeJwt(token);
  const audience = claims.aud;
  const audienceMatches =
    audience === config.oidc.audience ||
    (Array.isArray(audience) && audience.includes(config.oidc.audience));

  return {
    status: 'verified',
    header: {
      ...(typeof header.typ === 'string' ? { typ: header.typ } : {}),
      ...(typeof header.alg === 'string' ? { alg: header.alg } : {}),
      kidPresent: typeof header.kid === 'string' && header.kid.length > 0,
    },
    claims: {
      issuerMatches: claims.iss === config.oidc.issuer,
      audienceMatches,
      expNumeric: typeof claims.exp === 'number',
      nbf:
        claims.nbf === undefined
          ? 'absent'
          : typeof claims.nbf === 'number'
            ? 'numeric'
            : 'invalid',
      iatNumeric: typeof claims.iat === 'number',
      subjectNonEmpty: typeof claims.sub === 'string' && claims.sub.length > 0,
    },
  };
}

export async function inspectOidc(
  config: RuntimeConfig,
  environment: NodeJS.ProcessEnv,
  dependencies: OidcInspectionDependencies = {},
): Promise<OidcInspectionReport> {
  const fetchFn = dependencies.fetch ?? globalThis.fetch;
  const now = dependencies.now ?? (() => new Date());
  const discoveryDocument = await fetchJson(
    discoveryUrl(config.oidc.issuer),
    config.oidc.jwksTimeoutMs,
    fetchFn,
  );
  const jwksDocument = await fetchJson(
    new URL(config.oidc.jwksUri),
    config.oidc.jwksTimeoutMs,
    fetchFn,
  );
  const token = environment.OIDC_SMOKE_ACCESS_TOKEN;
  let accessToken: OidcInspectionReport['accessToken'] = { status: 'not-run' };

  if (typeof token === 'string' && token.length > 0) {
    try {
      await (dependencies.verifier ?? productionVerifier(config)).verify(token);
      accessToken = inspectVerifiedToken(token, config);
    } catch {
      accessToken = { status: 'failed' };
    }
  }

  return {
    observedAt: now().toISOString(),
    discovery: inspectDiscovery(discoveryDocument, config),
    jwks: inspectJwks(jwksDocument),
    accessToken,
  };
}

export async function runOidcInspectionCommand(): Promise<void> {
  if (process.argv.length > 2) {
    process.stderr.write(
      'OIDC inspection does not accept command-line arguments.\n',
    );
    process.exitCode = 1;
    return;
  }

  try {
    const report = await inspectOidc(
      parseRuntimeConfig(process.env),
      process.env,
    );
    process.stdout.write(`${JSON.stringify(report)}\n`);
  } catch {
    process.stderr.write(
      'OIDC inspection could not start with the current runtime configuration.\n',
    );
    process.exitCode = 1;
  }
}

if (
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === process.argv[1]
) {
  void runOidcInspectionCommand();
}
