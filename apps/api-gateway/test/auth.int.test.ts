import 'reflect-metadata';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { bearer, token, USER_ID } from './support/tokens.js';

// spec US-5, FR-021; research R-4; test cases TC-19…TC-22. The door of the gateway
// against a stub catalog that records what reaches it.
describe('the access token guard of the gateway', () => {
  let upstream: Server;
  let app: INestApplication;
  let reached: IncomingMessage | undefined;

  const http = () => request(app.getHttpServer() as Server);
  const ADMIN = '/api/v1/admin/catalog/brands';

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      reached = req;
      res
        .writeHead(200, { 'content-type': 'application/json' })
        .end('{"items":[],"nextCursor":null}');
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    process.env.CATALOG_SERVICE_URL = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
    app = await createApp();
    await app.init();
  });

  beforeEach(() => void (reached = undefined));

  afterAll(async () => {
    await app?.close();
    upstream?.closeAllConnections();
    await new Promise((resolve) => upstream?.close(resolve));
  });

  it('answers 401 with WWW-Authenticate: Bearer when no token is sent (TC-19)', async () => {
    const res = await http().get(ADMIN).expect(401);
    expect(res.headers['www-authenticate']).toBe('Bearer');
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.body).toMatchObject({ status: 401, detail: 'Sign in first' });
    expect(reached).toBeUndefined();
  });

  it.each([
    ['a token signed by another key', { foreignKey: true }, 'The access token is not valid'],
    ['an expired token', { expiresIn: -120 }, 'The access token has expired'],
    ['a token for another audience', { audience: 'someone-else' }, 'The access token is not valid'],
    ['a token of another issuer', { issuer: 'evil' }, 'The access token is not valid'],
    ['a token with an unknown role', { role: 'root' }, 'The access token is not valid'],
    ['a token whose subject is not a user id', { sub: 'admin' }, 'The access token is not valid'],
  ])('answers 401 invalid_token to %s (TC-19)', async (_what, options, detail) => {
    const res = await http()
      .get(ADMIN)
      .set('Authorization', await bearer({ role: 'admin', ...options }))
      .expect(401);
    expect(res.headers['www-authenticate']).toBe('Bearer error="invalid_token"');
    expect(res.body).toMatchObject({ detail });
    expect(reached).toBeUndefined();
  });

  it.each(['Basic dXNlcjpwYXNz', 'Bearer', 'Bearer not.a.jwt!', 'bearer x.y.z'])(
    'answers 401 to the Authorization %j',
    async (header) => {
      await http().get(ADMIN).set('Authorization', header).expect(401);
      expect(reached).toBeUndefined();
    },
  );

  it('tolerates 30 s of clock skew, not more', async () => {
    await http()
      .get(ADMIN)
      .set('Authorization', await bearer({ role: 'admin', expiresIn: -20 }))
      .expect(200);
  });

  it('answers 403 to a customer on the admin API, reaching nothing (TC-20, AC #2)', async () => {
    const res = await http()
      .get(ADMIN)
      .set('Authorization', await bearer())
      .expect(403);
    expect(res.body).toMatchObject({ status: 403, detail: 'This needs the admin role' });
    await http()
      .post(ADMIN)
      .set('Authorization', await bearer())
      .send({ name: 'X', slug: 'x' })
      .expect(403);
    expect(reached).toBeUndefined();
  });

  it('lets an admin through, passing the verified user on (TC-21)', async () => {
    await http()
      .get(ADMIN)
      .set('Authorization', await bearer({ role: 'admin' }))
      .expect(200);
    expect(reached?.headers['x-user-id']).toBe(USER_ID);
    expect(reached?.headers['x-user-role']).toBe('admin');
  });

  it("never passes on the client's own X-User headers (TC-22)", async () => {
    // As a customer claiming to be an admin: the token's role decides.
    await http()
      .get(ADMIN)
      .set('Authorization', await bearer())
      .set('X-User-Role', 'admin')
      .set('X-User-Id', '00000000-0000-7000-8000-000000000001')
      .expect(403);
    // An admin's request carries the token's user, not the header's.
    await http()
      .get(ADMIN)
      .set('Authorization', await bearer({ role: 'admin' }))
      .set('X-User-Id', '00000000-0000-7000-8000-000000000001')
      .expect(200);
    expect(reached?.headers['x-user-id']).toBe(USER_ID);
  });

  it('keeps the public API open, with or without a token, and sends it no user (TC-22)', async () => {
    await http().get('/api/v1/categories').expect(200);
    expect(reached?.headers['x-user-id']).toBeUndefined();
    await http().get('/api/v1/categories').set('Authorization', 'Bearer x.y.z').expect(200);
    await http()
      .get('/api/v1/categories')
      .set('X-User-Id', USER_ID)
      .set('X-User-Role', 'admin')
      .expect(200);
    expect(reached?.headers['x-user-id']).toBeUndefined();
    expect(reached?.headers['x-user-role']).toBeUndefined();
  });

  it('documents the bearer scheme', async () => {
    const res = await http().get('/docs-json').expect(200);
    const doc = res.body as { components: { securitySchemes: Record<string, unknown> } };
    expect(doc.components.securitySchemes.user).toMatchObject({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
    });
  });

  it('stops at start-up on a public key that is not one', async () => {
    const good = process.env.GATEWAY_JWT_PUBLIC_KEY;
    process.env.GATEWAY_JWT_PUBLIC_KEY = Buffer.from('nonsense').toString('base64');
    try {
      await expect(createApp()).rejects.toThrow(
        /GATEWAY_JWT_PUBLIC_KEY: not an Ed25519 public key/,
      );
    } finally {
      process.env.GATEWAY_JWT_PUBLIC_KEY = good;
    }
  });

  it("lets in a token identity-service's own signer made: one contract on both sides", async () => {
    // Imported by path, as identity is another app: its signer with the key of the run.
    const path = fileURLToPath(
      new URL('../../identity-service/src/auth/tokens.ts', import.meta.url),
    );
    const { AccessTokenSigner } = (await import(path)) as {
      AccessTokenSigner: new (env: { IDENTITY_JWT_PRIVATE_KEY: string }) => {
        sign(user: { id: string; role: 'admin' }, now: Date): Promise<{ token: string }>;
      };
    };
    const signer = new AccessTokenSigner({
      IDENTITY_JWT_PRIVATE_KEY: process.env.TEST_JWT_PRIVATE_KEY!,
    });
    const { token: signed } = await signer.sign({ id: USER_ID, role: 'admin' }, new Date());
    await http().get(ADMIN).set('Authorization', `Bearer ${signed}`).expect(200);
    expect(reached?.headers['x-user-id']).toBe(USER_ID);
  });

  it('verifies a token in well under 5 ms (NFR-001)', async () => {
    const { AccessTokenVerifier } = await import('../src/auth/access-token.verifier.js');
    const tokens = app.get(AccessTokenVerifier);
    const t = await token({ role: 'admin' });
    await tokens.verify(t);
    const started = performance.now();
    for (let i = 0; i < 200; i++) await tokens.verify(t);
    expect((performance.now() - started) / 200).toBeLessThan(5);
  });
});
