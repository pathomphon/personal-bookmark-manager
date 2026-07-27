import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose';

export const E2E_OIDC_ISSUER = 'http://127.0.0.1/issuer';
export const E2E_OIDC_AUDIENCE = 'bookmark-api';
export const E2E_OIDC_KID = 'e2e-rs256';
export const E2E_SUBJECTS = {
  alice: 'alice',
  bob: 'bob',
} as const;

type E2eSubject = (typeof E2E_SUBJECTS)[keyof typeof E2E_SUBJECTS];
type E2ePrivateKey = Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];

export class LoopbackJwksServer {
  private readonly server: Server;
  private readonly privateKey: E2ePrivateKey;
  private readonly publicJwk: JWK;
  private publishedKeys: readonly JWK[];
  private started = false;

  private constructor(privateKey: E2ePrivateKey, publicJwk: JWK) {
    this.privateKey = privateKey;
    this.publicJwk = publicJwk;
    this.publishedKeys = [publicJwk];
    this.server = createServer((request, response) => {
      if (request.method !== 'GET' || request.url !== '/jwks') {
        response.writeHead(404).end();
        return;
      }

      response
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ keys: this.publishedKeys }));
    });
  }

  static async create(): Promise<LoopbackJwksServer> {
    const { privateKey, publicKey } = await generateKeyPair('RS256', {
      extractable: true,
    });
    const publicJwk = await exportJWK(publicKey);
    publicJwk.kid = E2E_OIDC_KID;
    publicJwk.alg = 'RS256';
    publicJwk.use = 'sig';
    return new LoopbackJwksServer(privateKey, publicJwk);
  }

  get jwksUri(): string {
    if (!this.started) {
      throw new Error('JWKS server has not started');
    }

    const address = this.server.address() as AddressInfo;
    return `http://127.0.0.1:${address.port}/jwks`;
  }

  publish(keys: readonly JWK[] = [this.publicJwk]): void {
    this.publishedKeys = keys;
  }

  async start(): Promise<void> {
    if (this.started) return;

    await new Promise<void>((resolve, reject) => {
      const rejectStartup = (error: Error) => reject(error);
      this.server.once('error', rejectStartup);
      this.server.listen(0, '127.0.0.1', () => {
        this.server.off('error', rejectStartup);
        this.started = true;
        resolve();
      });
    });
  }

  async stop(): Promise<void> {
    if (!this.started) return;

    await new Promise<void>((resolve, reject) => {
      this.server.close((error) => (error ? reject(error) : resolve()));
    });
    this.started = false;
  }

  async sign(subject: E2eSubject = E2E_SUBJECTS.alice): Promise<string> {
    return new SignJWT()
      .setProtectedHeader({ alg: 'RS256', kid: E2E_OIDC_KID })
      .setIssuer(E2E_OIDC_ISSUER)
      .setAudience(E2E_OIDC_AUDIENCE)
      .setSubject(subject)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(this.privateKey);
  }
}
