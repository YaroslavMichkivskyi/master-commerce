import 'reflect-metadata';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { type AddressInfo } from 'node:net';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { bearer, USER_ID } from './support/tokens.js';

// spec FR-020, contracts/http.md: the identity API through the gateway, against a stub
// identity-service on a real socket that records what reaches it.

interface Seen {
  method?: string;
  url?: string;
  ifMatch?: string | string[];
  user?: string | string[];
  role?: string | string[];
  body: string;
}

const ID = '0193a7c2-5b1e-7c3d-9a57-1b2c3d4e5f60';
const TOKEN = { refreshToken: 'tUOsJ2ny3b5tEfV0e2xZ4H1c9lUq7kQwTnS8JmRg0aA' };
const ADDRESS = {
  fullName: 'Jan Novak',
  phone: '+420601234567',
  country: 'CZ',
  city: 'Ostrava',
  postalCode: '702 00',
  line1: 'Nadrazni 1',
};

// Method, gateway path (after /api/v1), body, signed in?, identity's path, its status.
const ROUTES: [string, string, object | undefined, boolean, string, number][] = [
  ['POST', '/auth/sign-up', { email: 'a@b.cz', password: 'correct-horse', name: 'A' }, false, '/auth/sign-up', 201],
  ['POST', '/auth/sign-in', { email: 'a@b.cz', password: 'x' }, false, '/auth/sign-in', 200],
  ['POST', '/auth/refresh', TOKEN, false, '/auth/refresh', 200],
  ['POST', '/auth/sign-out', TOKEN, false, '/auth/sign-out', 204],
  ['GET', '/me', undefined, true, '/me', 200],
  ['PATCH', '/me', { name: 'Jan' }, true, '/me', 200],
  ['PUT', '/me/password', { currentPassword: 'a', newPassword: 'new-horse-x', ...TOKEN }, true, '/me/password', 204],
  ['GET', '/me/addresses', undefined, true, '/me/addresses', 200],
  ['POST', '/me/addresses', ADDRESS, true, '/me/addresses', 201],
  ['PATCH', `/me/addresses/${ID}`, { city: 'Brno' }, true, `/me/addresses/${ID}`, 200],
  ['DELETE', `/me/addresses/${ID}`, undefined, true, `/me/addresses/${ID}`, 204],
]; // prettier-ignore

describe('api-gateway identity API -> identity-service', () => {
  let upstream: Server;
  let seen: Seen | undefined;
  let answer: (req: IncomingMessage, res: ServerResponse) => void;
  let app: INestApplication;
  let customer: string;

  const http = () => request(app.getHttpServer() as Server);

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString()));
      req.on('end', () => {
        seen = {
          method: req.method,
          url: req.url,
          ifMatch: req.headers['if-match'],
          user: req.headers['x-user-id'],
          role: req.headers['x-user-role'],
          body,
        };
        answer(req, res);
      });
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    process.env.IDENTITY_SERVICE_URL = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
    process.env.UPSTREAM_TIMEOUT_MS = '300';
    app = await createApp();
    await app.init();
    customer = await bearer();
  });

  afterAll(async () => {
    await app?.close();
    upstream?.closeAllConnections();
    await new Promise((resolve) => upstream?.close(resolve));
  });

  beforeEach(() => {
    seen = undefined;
  });

  it.each(ROUTES)(
    '%s %s reaches identity as it was sent',
    async (method, path, body, signedIn, target, status) => {
      answer = (_req, res) => {
        if (status === 204) return void res.writeHead(204).end();
        res
          .writeHead(status, { 'content-type': 'application/json', etag: '"4"' })
          .end(JSON.stringify({ id: ID, version: 4 }));
      };
      let call = http()[method.toLowerCase() as 'get'](`/api/v1${path}`).set('If-Match', '"3"');
      if (signedIn) call = call.set('Authorization', customer);
      const res = await (body ? call.send(body) : call);

      expect(res.status).toBe(status);
      expect(seen).toMatchObject({ method, url: target });
      expect(seen?.body ? JSON.parse(seen.body) : undefined).toEqual(body);
      if (status !== 204) {
        expect(res.body).toEqual({ id: ID, version: 4 });
        expect(res.headers.etag).toBe('"4"');
      }
      // The signed-in user goes along from the token; the public routes send none.
      expect(seen?.user).toBe(signedIn ? USER_ID : undefined);
      expect(seen?.role).toBe(signedIn ? 'customer' : undefined);
      // Only a change of something that exists names its version.
      const versioned = method === 'PATCH' || method === 'DELETE';
      expect(seen?.ifMatch).toBe(versioned ? '"3"' : undefined);
    },
  );

  it.each(ROUTES.filter((r) => r[3]))(
    '%s %s answers 401 without a token, reaching nothing',
    async (method, path, body) => {
      const call = http()[method.toLowerCase() as 'get'](`/api/v1${path}`);
      await (body ? call.send(body) : call).expect(401);
      expect(seen).toBeUndefined();
    },
  );

  it("passes identity's problems on with their detail and field errors", async () => {
    answer = (_req, res) =>
      void res
        .writeHead(409, { 'content-type': 'application/problem+json' })
        .end(JSON.stringify({ status: 409, detail: 'This e-mail cannot be used' }));
    const conflict = await http()
      .post('/api/v1/auth/sign-up')
      .send({ email: 'a@b.cz', password: 'correct-horse', name: 'A' })
      .expect(409);
    expect(conflict.body).toMatchObject({
      detail: 'This e-mail cannot be used',
      instance: '/api/v1/auth/sign-up',
    });
    answer = (_req, res) =>
      void res.writeHead(400, { 'content-type': 'application/problem+json' }).end(
        JSON.stringify({
          status: 400,
          detail: 'The request is invalid',
          errors: [{ field: 'currentPassword', messages: ['currentPassword is wrong'] }],
        }),
      );
    const wrong = await http()
      .put('/api/v1/me/password')
      .set('Authorization', customer)
      .send({ currentPassword: 'a', newPassword: 'new-horse-x', ...TOKEN })
      .expect(400);
    expect(wrong.body).toMatchObject({ errors: [{ field: 'currentPassword' }] });
  });

  it('checks the request itself before calling identity', async () => {
    await http()
      .post('/api/v1/auth/sign-up')
      .send({ email: 'x', password: 'short', name: '' })
      .expect(400);
    await http().post('/api/v1/auth/refresh').send({ refreshToken: 'nope' }).expect(400);
    await http()
      .patch('/api/v1/me/addresses/not-a-uuid')
      .set('Authorization', customer)
      .send({ city: 'X' })
      .expect(400);
    expect(seen).toBeUndefined();
  });

  it('answers 502 for an identity 5xx and 503 when it does not answer', async () => {
    answer = (_req, res) => void res.writeHead(500).end();
    await http().post('/api/v1/auth/sign-in').send({ email: 'a@b.cz', password: 'x' }).expect(502);
    answer = () => undefined;
    await http().post('/api/v1/auth/sign-in').send({ email: 'a@b.cz', password: 'x' }).expect(503);
  });

  describe('the sign-in limit (FR-022, US-6, TC-24, TC-25)', () => {
    const wrongPassword = () =>
      void (answer = (_req, res) =>
        void res
          .writeHead(401, { 'content-type': 'application/problem+json' })
          .end(JSON.stringify({ status: 401, detail: 'E-mail or password is wrong' })));
    const signIn = (email: string, from: string) =>
      http()
        .post('/api/v1/auth/sign-in')
        .set('X-Forwarded-For', from)
        .send({ email, password: 'guess' });

    it('refuses the 6th attempt after 5 failures with 429 and Retry-After, reaching nothing', async () => {
      wrongPassword();
      for (let i = 0; i < 5; i++) await signIn('limit@example.test', '203.0.113.10').expect(401);
      seen = undefined;
      const res = await signIn('LIMIT@example.test', '203.0.113.10').expect(429);
      expect(res.headers['retry-after']).toMatch(/^\d+$/);
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(800);
      expect(res.body).toMatchObject({ status: 429 });
      expect(seen).toBeUndefined();
    });

    it('lets the same e-mail in from another client address (behind a trusted hop)', async () => {
      wrongPassword();
      for (let i = 0; i < 5; i++) await signIn('other@example.test', '203.0.113.11').expect(401);
      await signIn('other@example.test', '198.51.100.11').expect(401); // reached identity
      expect(seen).toBeDefined();
    });

    it('lets only 5 of 10 wrong sign-ins sent at once reach identity (AI review of TASK-7)', async () => {
      let reached = 0;
      answer = (_req, res) => {
        reached += 1;
        // As slow as a password check, so all ten are on their way together.
        setTimeout(
          () =>
            res
              .writeHead(401, { 'content-type': 'application/problem+json' })
              .end(JSON.stringify({ status: 401, detail: 'E-mail or password is wrong' })),
          200,
        );
      };
      const statuses = (
        await Promise.all(
          Array.from({ length: 10 }, () => signIn('burst@example.test', '203.0.113.12')),
        )
      ).map((res) => res.status);
      // What matters: 5 reach identity, 5 are refused before it. (How each of the five
      // ends is the stub's matter; on a loaded CI runner one may time out.)
      expect(reached).toBe(5);
      expect(statuses.filter((s) => s === 429)).toHaveLength(5);
    });

    it('counts no failure when identity does not answer', async () => {
      answer = () => undefined;
      for (let i = 0; i < 6; i++) await signIn('down@example.test', '203.0.113.13').expect(503);
      wrongPassword();
      await signIn('down@example.test', '203.0.113.13').expect(401); // reached identity
    });

    it('documents the 429', async () => {
      const { paths } = (await http().get('/docs-json').expect(200)).body as {
        paths: Record<string, Record<string, { responses: object }>>;
      };
      expect(Object.keys(paths['/api/v1/auth/sign-in']!.post!.responses)).toContain('429');
    });
  });

  it('documents the 11 operations: auth public, me signed in, with the forwarding answers', async () => {
    const { paths } = (await http().get('/docs-json').expect(200)).body as {
      paths: Record<string, Record<string, { security: unknown[]; responses: object }>>;
    };
    const operations = Object.entries(paths)
      .filter(([p]) => p.startsWith('/api/v1/auth') || p.startsWith('/api/v1/me'))
      .flatMap(([p, item]) => Object.entries(item).map(([m, op]) => ({ p, m, op })));
    expect(operations).toHaveLength(ROUTES.length);
    for (const { p, m, op } of operations) {
      const signedIn = p.startsWith('/api/v1/me');
      expect(op.security, `${m} ${p}`).toEqual(signedIn ? [{ user: [] }] : []);
      expect(Object.keys(op.responses)).toEqual(
        expect.arrayContaining(['400', '502', '503', ...(signedIn ? ['401'] : [])]),
      );
    }
  });
});
