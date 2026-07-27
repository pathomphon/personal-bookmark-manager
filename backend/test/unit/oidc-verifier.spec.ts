import {
  generateKeyPair,
  generateSecret,
  SignJWT,
  type JWTVerifyGetKey,
} from 'jose';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  AuthenticationRequiredError,
  DependencyUnavailableError,
} from '../../src/errors/public-errors.js';
import { JoseOidcVerifier } from '../../src/auth/oidc-verifier.js';

const issuer = 'https://issuer.example.test/';
const audience = 'bookmark-api';
const now = Math.floor(Date.now() / 1000);

let privateKey: Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];
let publicKey: Awaited<ReturnType<typeof generateKeyPair>>['publicKey'];

beforeAll(async () => {
  ({ privateKey, publicKey } = await generateKeyPair('RS256'));
});

function resolverFor(
  key: Awaited<ReturnType<typeof generateKeyPair>>['publicKey'],
): JWTVerifyGetKey {
  return async () => key;
}

async function signRs256(
  options: {
    issuer?: string;
    audience?: string;
    subject?: string;
    issuedAt?: number;
    expiresAt?: number;
    notBefore?: number;
  } = {},
): Promise<string> {
  const jwt = new SignJWT()
    .setProtectedHeader({ alg: 'RS256', kid: 'ephemeral-rs256' })
    .setIssuer(options.issuer ?? issuer)
    .setAudience(options.audience ?? audience);

  if (options.subject !== undefined) jwt.setSubject(options.subject);
  if (options.issuedAt !== undefined) jwt.setIssuedAt(options.issuedAt);
  if (options.expiresAt !== undefined) jwt.setExpirationTime(options.expiresAt);
  if (options.notBefore !== undefined) jwt.setNotBefore(options.notBefore);

  return jwt.sign(privateKey);
}

function createVerifier(resolver = resolverFor(publicKey)): JoseOidcVerifier {
  return new JoseOidcVerifier(resolver, {
    issuer,
    audience,
    allowedAlgorithms: ['RS256'],
    maxTokenAgeSeconds: 60,
    clockToleranceSeconds: 0,
  });
}

describe('JoseOidcVerifier', () => {
  it('returns only the verified non-empty subject', async () => {
    const token = await signRs256({
      subject: 'alice',
      issuedAt: now,
      expiresAt: now + 60,
    });

    await expect(createVerifier().verify(token)).resolves.toEqual({
      subject: 'alice',
    });
  });

  it('rejects a real HS256 token outside the server algorithm allowlist', async () => {
    const secret = await generateSecret('HS256');
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256', kid: 'symmetric' })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject('alice')
      .setIssuedAt(now)
      .setExpirationTime(now + 60)
      .sign(secret);

    const dependencyResolver = vi.fn(async () => {
      throw new DependencyUnavailableError();
    }) as unknown as JWTVerifyGetKey;

    await expect(
      createVerifier(dependencyResolver).verify(token),
    ).rejects.toBeInstanceOf(AuthenticationRequiredError);
    expect(dependencyResolver).not.toHaveBeenCalled();
  });

  it.each([
    [
      'wrong issuer',
      {
        issuer: 'https://other.example.test/',
        subject: 'alice',
        issuedAt: now,
        expiresAt: now + 60,
      },
    ],
    [
      'wrong audience',
      {
        audience: 'another-api',
        subject: 'alice',
        issuedAt: now,
        expiresAt: now + 60,
      },
    ],
    ['expired', { subject: 'alice', issuedAt: now - 120, expiresAt: now - 1 }],
    [
      'future not-before',
      {
        subject: 'alice',
        issuedAt: now,
        expiresAt: now + 60,
        notBefore: now + 600,
      },
    ],
    ['too old', { subject: 'alice', issuedAt: now - 61, expiresAt: now + 60 }],
    ['missing expiration', { subject: 'alice', issuedAt: now }],
    ['missing issued-at', { subject: 'alice', expiresAt: now + 60 }],
    ['missing subject', { issuedAt: now, expiresAt: now + 60 }],
    ['empty subject', { subject: '', issuedAt: now, expiresAt: now + 60 }],
  ])('rejects %s after real signature verification', async (_name, options) => {
    await expect(
      createVerifier().verify(await signRs256(options)),
    ).rejects.toBeInstanceOf(AuthenticationRequiredError);
  });

  it('preserves trusted-key dependency failures', async () => {
    const token = await signRs256({
      subject: 'alice',
      issuedAt: now,
      expiresAt: now + 60,
    });
    const resolver = (async () => {
      throw new DependencyUnavailableError();
    }) as JWTVerifyGetKey;

    await expect(createVerifier(resolver).verify(token)).rejects.toBeInstanceOf(
      DependencyUnavailableError,
    );
  });

  it('classifies an unknown trusted key as an authentication failure', async () => {
    const token = await signRs256({
      subject: 'alice',
      issuedAt: now,
      expiresAt: now + 60,
    });
    const resolver = (async () => {
      throw new AuthenticationRequiredError();
    }) as JWTVerifyGetKey;

    await expect(createVerifier(resolver).verify(token)).rejects.toBeInstanceOf(
      AuthenticationRequiredError,
    );
  });

  it('rethrows an unexpected resolver failure unchanged', async () => {
    const token = await signRs256({
      subject: 'alice',
      issuedAt: now,
      expiresAt: now + 60,
    });
    const sentinel = new Error('unexpected verifier sentinel');
    const resolver = (async () => {
      throw sentinel;
    }) as JWTVerifyGetKey;

    await expect(createVerifier(resolver).verify(token)).rejects.toBe(sentinel);
  });
});
