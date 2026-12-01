import 'reflect-metadata';
import { createPublicKey } from 'node:crypto';
import { type Server } from 'node:http';
import { type INestApplication } from '@nestjs/common';
import type { SessionDto } from '@master-commerce/dto';
import { jwtVerify } from 'jose';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { Clock } from '../src/auth/clock.js';
import { ACCESS_TOKEN_AUDIENCE, ACCESS_TOKEN_ISSUER } from '@master-commerce/dto';
import { readEd25519PrivateKey } from '@master-commerce/service-core';
import { type IdentityDatabase, startIdentityDatabase } from './support/identity-database.js';

// specs/007-identity: US-1…US-3, FR-001…FR-003, FR-010…FR-014, NFR-002; research R-1…R-3.
describe('sign-up, sign-in, refresh, sign-out', () => {
  let db: IdentityDatabase;
  let app: INestApplication;
  let owner: pg.Client;
  let now: Date;
  const output: string[] = [];

  const http = () => request(app.getHttpServer() as Server);
  const at = (iso: string) => (now = new Date(iso));
  const later = (seconds: number) => (now = new Date(now.getTime() + seconds * 1000));
  const signUp = (email: string, password = 'correct-horse', name = 'Jan') =>
    http().post('/auth/sign-up').send({ email, password, name });
  const signIn = (email: string, password = 'correct-horse') =>
    http().post('/auth/sign-in').send({ email, password });
  const refresh = (refreshToken: string) => http().post('/auth/refresh').send({ refreshToken });
  const session = (res: { body: unknown }) => res.body as SessionDto;

  beforeAll(async () => {
    db = await startIdentityDatabase();
    process.env.IDENTITY_DATABASE_URL = db.appUrl;
    // Everything the service logs, to check that no secret is ever in it (NFR-002).
    const write = process.stdout.write.bind(process.stdout);
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk, ...rest) => {
      output.push(String(chunk));
      return write(chunk, ...(rest as []));
    });
    app = await createApp();
    await app.init();
    vi.spyOn(app.get(Clock), 'now').mockImplementation(() => now);
    owner = new pg.Client({ connectionString: db.ownerUrl });
    await owner.connect();
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await owner?.end();
    await app?.close();
    await db?.container.stop();
  });

  beforeEach(() => void at('2026-11-29T10:00:00Z'));

  describe('sign-up (US-1, FR-001…FR-003)', () => {
    it('creates a customer, trimmed and lower-cased, signed in at once', async () => {
      const res = await signUp('  Jan.Novak@Example.TEST ', 'correct-horse', ' Jan Novak ').expect(
        201,
      );
      const body = session(res);
      expect(body.user).toMatchObject({
        email: 'jan.novak@example.test',
        name: 'Jan Novak',
        role: 'customer',
      });
      expect(body.refreshToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(body.accessTokenExpiresAt).toBe('2026-11-29T10:15:00.000Z');
      expect(body.refreshTokenExpiresAt).toBe('2026-12-29T10:00:00.000Z');
      const { rows } = await owner.query<{ id: string; created_by: string; hash: string }>(
        `SELECT id, created_by, password_hash AS hash FROM app_user WHERE email = $1`,
        ['jan.novak@example.test'],
      );
      expect(rows[0]?.created_by).toBe(rows[0]?.id);
      expect(rows[0]?.hash).toMatch(/^\$argon2id\$/);
    });

    it('signs an access token the public key verifies, with the id and role', async () => {
      const body = session(await signUp('token@example.test').expect(201));
      const publicKey = createPublicKey(
        readEd25519PrivateKey(process.env.IDENTITY_JWT_PRIVATE_KEY!, 'IDENTITY_JWT_PRIVATE_KEY'),
      );
      const { payload } = await jwtVerify(body.accessToken, publicKey, {
        issuer: ACCESS_TOKEN_ISSUER,
        audience: ACCESS_TOKEN_AUDIENCE,
        currentDate: now,
      });
      expect(payload).toMatchObject({ sub: body.user.id, role: 'customer' });
    });

    it('refuses a taken e-mail in any letter case, saying no more', async () => {
      await signUp('taken@example.test').expect(201);
      const res = await signUp('TAKEN@example.test').expect(409);
      expect(res.body).toMatchObject({ status: 409, detail: 'This e-mail cannot be used' });
      const { rows } = await owner.query(
        `SELECT 1 FROM app_user WHERE email = 'taken@example.test'`,
      );
      expect(rows).toHaveLength(1);
    });

    it('refuses bad input naming each field, and never makes an admin', async () => {
      const res = await http()
        .post('/auth/sign-up')
        .send({ email: 'x', password: 'short', name: '', role: 'admin' })
        .expect(400);
      const fields = (res.body as { errors: { field: string }[] }).errors.map((e) => e.field);
      expect(fields.sort()).toEqual(['email', 'name', 'password', 'role']);
    });
  });

  describe('sign-in (US-2, FR-010)', () => {
    beforeAll(async () => {
      at('2026-11-29T10:00:00Z');
      await signUp('signin@example.test').expect(201);
    });

    it('signs in with the e-mail in any letter case', async () => {
      const body = session(await signIn('SignIn@Example.test').expect(200));
      expect(body.user.email).toBe('signin@example.test');
    });

    it('answers a wrong password and an unknown e-mail the same way', async () => {
      const wrong = await signIn('signin@example.test', 'wrong-password').expect(401);
      const unknown = await signIn('nobody@example.test').expect(401);
      const strip = (b: object) => ({ ...b, instance: undefined });
      expect(strip(wrong.body as object)).toEqual(strip(unknown.body as object));
      expect(wrong.body).toMatchObject({ detail: 'E-mail or password is wrong' });
    });
  });

  describe('refresh (US-3, FR-012)', () => {
    let first: SessionDto;
    beforeEach(async () => {
      first = session(await signUp(`r${String(now.getTime())}${Math.random()}@example.test`));
    });

    it('trades a token for a new pair once; the new one works', async () => {
      const second = session(await refresh(first.refreshToken).expect(200));
      expect(second.refreshToken).not.toBe(first.refreshToken);
      expect(second.user).toEqual(first.user);
      await refresh(second.refreshToken).expect(200);
    });

    it('lets the just-used token be used again within 30 s: both new tokens work', async () => {
      const a = session(await refresh(first.refreshToken).expect(200));
      later(29);
      const b = session(await refresh(first.refreshToken).expect(200));
      expect(b.refreshToken).not.toBe(a.refreshToken);
      await refresh(a.refreshToken).expect(200);
      await refresh(b.refreshToken).expect(200);
    });

    it('refuses a used token after 30 s and ends the whole sign-in (AC #3)', async () => {
      const second = session(await refresh(first.refreshToken).expect(200));
      later(31);
      const res = await refresh(first.refreshToken).expect(401);
      expect(res.body).toMatchObject({ detail: 'The session has ended; sign in again' });
      // The token issued from it was not used, and still dies: it may be the thief's.
      await refresh(second.refreshToken).expect(401);
    });

    it('gives the grace to the latest used token only', async () => {
      const second = session(await refresh(first.refreshToken).expect(200));
      later(5);
      const third = session(await refresh(second.refreshToken).expect(200));
      later(5);
      // first was used 10 s ago, within 30 s, but second was used after it.
      await refresh(first.refreshToken).expect(401);
      await refresh(third.refreshToken).expect(401);
    });

    it('lets two refreshes of one token at the same moment both succeed', async () => {
      const [a, b] = await Promise.all([refresh(first.refreshToken), refresh(first.refreshToken)]);
      expect([a.status, b.status]).toEqual([200, 200]);
      await refresh(session(a).refreshToken).expect(200);
      await refresh(session(b).refreshToken).expect(200);
    });

    it('refuses an expired token without ending other sessions of the sign-in', async () => {
      later(30 * 24 * 3600 + 1);
      await refresh(first.refreshToken).expect(401);
      const { rows } = await owner.query(
        `SELECT revoked_at FROM refresh_token WHERE family_id =
           (SELECT family_id FROM refresh_token ORDER BY issued_at DESC, id DESC LIMIT 1)`,
      );
      expect(rows.every((r: { revoked_at: Date | null }) => r.revoked_at === null)).toBe(true);
    });

    it('refuses an unknown or malformed token', async () => {
      await refresh('A'.repeat(43)).expect(401);
      await refresh('not a token').expect(400);
    });

    it('stores no token, only its 32-byte hash (FR-014)', async () => {
      const { rows } = await owner.query<{ hash: Buffer }>(
        `SELECT token_hash AS hash FROM refresh_token`,
      );
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(row.hash).toHaveLength(32);
        expect(row.hash.toString('base64url')).not.toBe(first.refreshToken);
      }
    });
  });

  describe('sign-out (US-2, FR-013)', () => {
    it('ends the sign-in: neither its token nor any later one refreshes', async () => {
      const first = session(await signUp('out@example.test').expect(201));
      const second = session(await refresh(first.refreshToken).expect(200));
      await http().post('/auth/sign-out').send({ refreshToken: second.refreshToken }).expect(204);
      await refresh(second.refreshToken).expect(401);
    });

    it('leaves the other sign-ins of the account alone', async () => {
      const phone = session(await signIn('out@example.test').expect(200));
      const laptop = session(await signIn('out@example.test').expect(200));
      await http().post('/auth/sign-out').send({ refreshToken: phone.refreshToken }).expect(204);
      await refresh(laptop.refreshToken).expect(200);
    });

    it('answers 204 for an unknown token', async () => {
      await http()
        .post('/auth/sign-out')
        .send({ refreshToken: 'B'.repeat(43) })
        .expect(204);
    });
  });

  it('documents the four operations as public, with their answers', async () => {
    const res = await http().get('/docs-json').expect(200);
    const paths = (res.body as { paths: Record<string, Record<string, { responses: object }>> })
      .paths;
    expect(
      Object.keys(paths)
        .filter((p) => p.startsWith('/auth'))
        .sort(),
    ).toEqual(['/auth/refresh', '/auth/sign-in', '/auth/sign-out', '/auth/sign-up']);
    expect(Object.keys(paths['/auth/sign-in']!.post!.responses)).toEqual(
      expect.arrayContaining(['200', '400', '401', '500']),
    );
  });

  // Last: everything above has been logged by now.
  it('never logs a password or a token (NFR-002)', async () => {
    const body = session(await signUp('logs@example.test', 'secret-password-42').expect(201));
    await refresh(body.refreshToken).expect(200);
    await signIn('logs@example.test', 'wrong-password-43').expect(401);
    const log = output.join('');
    expect(log).toContain('/auth/sign-up');
    for (const secret of [
      'secret-password-42',
      'wrong-password-43',
      body.refreshToken,
      body.accessToken,
    ]) {
      expect(log).not.toContain(secret);
    }
  });
});
