import { createServer, type Server } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import {
  exportJWK,
  generateKeyPair,
  generateSecret,
  SignJWT,
  type JWK,
  type JWTPayload,
} from 'jose';

export const E2E_OIDC_ISSUER = 'http://127.0.0.1/issuer';
export const E2E_OIDC_AUDIENCE = 'bookmark-api';
export const E2E_OIDC_KID = 'e2e-rs256';
export const E2E_SUBJECTS = {
  alice: 'alice',
  bob: 'bob',
} as const;

type E2eSubject = (typeof E2E_SUBJECTS)[keyof typeof E2E_SUBJECTS];
type E2ePrivateKey = Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];

export type JwksResponseMode = 'normal' | 'timeout' | 'malformed' | 'http500';

export interface E2eSigningKey {
  readonly kid: string;
  readonly publicJwk: JWK;
  readonly privateKey: E2ePrivateKey;
}

export interface E2eTokenOptions {
  readonly claims?: Record<string, unknown>;
  readonly kid?: string;
}

export class LoopbackJwksServer {
  private readonly server: Server;
  private readonly primaryKey: E2eSigningKey;
  private publishedKeys: readonly JWK[];
  private readonly sockets = new Set<Socket>();
  private responseMode: JwksResponseMode = 'normal';
  private url: string | undefined;
  private started = false;
  private requests = 0;
  private aborted = 0;

  private constructor(primaryKey: E2eSigningKey) {
    this.primaryKey = primaryKey;
    this.publishedKeys = [primaryKey.publicJwk];
    this.server = createServer((request, response) => {
      if (request.method !== 'GET' || request.url !== '/jwks') {
        response.writeHead(404).end();
        return;
      }

      this.requests += 1;
      request.once('aborted', () => {
        this.aborted += 1;
      });

      if (this.responseMode === 'timeout') return;

      if (this.responseMode === 'http500') {
        response.writeHead(500).end('unavailable');
        return;
      }

      if (this.responseMode === 'malformed') {
        response
          .writeHead(200, { 'content-type': 'application/json' })
          .end('{not-json');
        return;
      }

      response
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ keys: this.publishedKeys }));
    });
    this.server.on('connection', (socket) => {
      this.sockets.add(socket);
      socket.once('close', () => this.sockets.delete(socket));
    });
  }

  static async create(): Promise<LoopbackJwksServer> {
    return new LoopbackJwksServer(await LoopbackJwksServer.createKey());
  }

  private static async createKey(kid = E2E_OIDC_KID): Promise<E2eSigningKey> {
    const { privateKey, publicKey } = await generateKeyPair('RS256', {
      extractable: true,
    });
    const publicJwk = await exportJWK(publicKey);
    publicJwk.kid = kid;
    publicJwk.alg = 'RS256';
    publicJwk.use = 'sig';
    return { kid, publicJwk, privateKey };
  }

  get jwksUri(): string {
    if (this.url === undefined) {
      throw new Error('JWKS server has not started');
    }

    return this.url;
  }

  get requestCount(): number {
    return this.requests;
  }

  get abortedRequestCount(): number {
    return this.aborted;
  }

  get publicJwk(): JWK {
    return this.primaryKey.publicJwk;
  }

  publish(keys: readonly JWK[] = [this.primaryKey.publicJwk]): void {
    this.publishedKeys = keys;
  }

  setResponseMode(mode: JwksResponseMode): void {
    this.responseMode = mode;
  }

  async createRotatedKey(kid: string): Promise<E2eSigningKey> {
    return LoopbackJwksServer.createKey(kid);
  }

  async start(): Promise<void> {
    if (this.started) return;

    await new Promise<void>((resolve, reject) => {
      const rejectStartup = (error: Error) => reject(error);
      this.server.once('error', rejectStartup);
      this.server.listen(0, '127.0.0.1', () => {
        this.server.off('error', rejectStartup);
        this.started = true;
        const address = this.server.address() as AddressInfo;
        this.url = `http://127.0.0.1:${address.port}/jwks`;
        resolve();
      });
    });
  }

  async stop(): Promise<void> {
    if (!this.started) return;

    await new Promise<void>((resolve, reject) => {
      this.server.close((error) => (error ? reject(error) : resolve()));
      for (const socket of this.sockets) socket.destroy();
    });
    this.started = false;
  }

  async sign(
    subject: string | undefined = E2E_SUBJECTS.alice,
    options: E2eTokenOptions = {},
  ): Promise<string> {
    return this.signWith(this.primaryKey, subject, options);
  }

  async signWith(
    key: E2eSigningKey,
    subject: string | undefined,
    options: E2eTokenOptions = {},
  ): Promise<string> {
    const claims: JWTPayload = {
      iss: E2E_OIDC_ISSUER,
      aud: E2E_OIDC_AUDIENCE,
      sub: subject,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 300,
    };
    Object.assign(claims, options.claims);

    return new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256', kid: options.kid ?? key.kid })
      .sign(key.privateKey);
  }

  async signWithInvalidSignature(
    subject: E2eSubject = E2E_SUBJECTS.alice,
  ): Promise<string> {
    const wrongKey = await LoopbackJwksServer.createKey(E2E_OIDC_KID);
    return this.signWith(wrongKey, subject, { kid: E2E_OIDC_KID });
  }

  async signWithUnsupportedAlgorithm(
    subject: E2eSubject = E2E_SUBJECTS.alice,
  ): Promise<string> {
    const secret = await generateSecret('HS256');
    return new SignJWT({
      iss: E2E_OIDC_ISSUER,
      aud: E2E_OIDC_AUDIENCE,
      sub: subject,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 300,
    })
      .setProtectedHeader({ alg: 'HS256', kid: E2E_OIDC_KID })
      .sign(secret);
  }
}
