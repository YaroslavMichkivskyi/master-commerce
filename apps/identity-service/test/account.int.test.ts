import 'reflect-metadata';
import { type Server } from 'node:http';
import { type INestApplication } from '@nestjs/common';
import type { ProfileDto, SessionDto } from '@master-commerce/dto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { type IdentityDatabase, startIdentityDatabase } from './support/identity-database.js';

// specs/007-identity: FR-004, FR-013, US-3 (password change), contracts/http.md "Me".
describe('the account under /me', () => {
  let db: IdentityDatabase;
  let app: INestApplication;
  let n = 0;

  const http = () => request(app.getHttpServer() as Server);
  /** A new account, signed in; requests as the gateway would send them for it. */
  async function account(password = 'correct-horse') {
    const email = `me${String(++n)}@example.test`;
    const res = await http()
      .post('/auth/sign-up')
      .send({ email, password, name: 'Jan' })
      .expect(201);
    const session = res.body as SessionDto;
    const as = (req: request.Test) =>
      req.set('X-User-Id', session.user.id).set('X-User-Role', session.user.role);
    return { email, password, session, as };
  }

  beforeAll(async () => {
    db = await startIdentityDatabase();
    process.env.IDENTITY_DATABASE_URL = db.appUrl;
    app = await createApp();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await db?.container.stop();
  });

  it('answers 401 without the user the gateway passes on', async () => {
    await http().get('/me').expect(401);
    await http().put('/me/password').send({}).expect(401);
  });

  it('reads the profile with its version as the ETag (AC #1)', async () => {
    const { email, session, as } = await account();
    const res = await as(http().get('/me')).expect(200);
    expect(res.body).toMatchObject({ id: session.user.id, email, name: 'Jan', role: 'customer' });
    expect(res.headers.etag).toBe(`"${String((res.body as ProfileDto).version)}"`);
  });

  it('renames with If-Match: the right version only', async () => {
    const { as } = await account();
    const read = (await as(http().get('/me')).expect(200)).body as ProfileDto;
    await as(http().patch('/me')).send({ name: 'Nope' }).expect(428);
    const res = await as(http().patch('/me'))
      .set('If-Match', `"${String(read.version)}"`)
      .send({ name: '  Jan Renamed ' })
      .expect(200);
    expect(res.body).toMatchObject({ name: 'Jan Renamed', version: read.version + 1 });
    const stale = await as(http().patch('/me'))
      .set('If-Match', `"${String(read.version)}"`)
      .send({ name: 'Lost' })
      .expect(412);
    expect(stale.body).toMatchObject({ status: 412 });
    await as(http().patch('/me'))
      .set('If-Match', `"${String(read.version + 1)}"`)
      .send({ name: '' })
      .expect(400);
  });

  it('refuses a field that is not the name', async () => {
    const { as } = await account();
    const read = (await as(http().get('/me')).expect(200)).body as ProfileDto;
    await as(http().patch('/me'))
      .set('If-Match', `"${String(read.version)}"`)
      .send({ role: 'admin' })
      .expect(400);
  });

  describe('PUT /me/password', () => {
    it('changes it; the other sign-ins end, this one stays (US-3, FR-013)', async () => {
      const { email, password, session, as } = await account();
      const other = (await http().post('/auth/sign-in').send({ email, password }).expect(200))
        .body as SessionDto;
      await as(http().put('/me/password'))
        .send({
          currentPassword: password,
          newPassword: 'new-horse-battery',
          refreshToken: session.refreshToken,
        })
        .expect(204);
      await http().post('/auth/refresh').send({ refreshToken: other.refreshToken }).expect(401);
      await http().post('/auth/refresh').send({ refreshToken: session.refreshToken }).expect(200);
      await http().post('/auth/sign-in').send({ email, password }).expect(401);
      await http().post('/auth/sign-in').send({ email, password: 'new-horse-battery' }).expect(200);
    });

    it('refuses a wrong current password as a field error, changing nothing', async () => {
      const { email, password, session, as } = await account();
      const res = await as(http().put('/me/password'))
        .send({
          currentPassword: 'not-it',
          newPassword: 'new-horse-battery',
          refreshToken: session.refreshToken,
        })
        .expect(400);
      expect(res.body).toMatchObject({
        errors: [{ field: 'currentPassword', messages: ['currentPassword is wrong'] }],
      });
      await http().post('/auth/sign-in').send({ email, password }).expect(200);
    });

    it('refuses the e-mail as the new password, and a too short one', async () => {
      const { email, password, session, as } = await account();
      const res = await as(http().put('/me/password'))
        .send({
          currentPassword: password,
          newPassword: email.toUpperCase(),
          refreshToken: session.refreshToken,
        })
        .expect(400);
      expect(res.body).toMatchObject({ errors: [{ field: 'newPassword' }] });
      await as(http().put('/me/password'))
        .send({
          currentPassword: password,
          newPassword: 'short',
          refreshToken: session.refreshToken,
        })
        .expect(400);
    });

    it("keeps no session with another user's token: all of this user's end", async () => {
      const a = await account();
      const b = await account();
      await a
        .as(http().put('/me/password'))
        .send({
          currentPassword: a.password,
          newPassword: 'new-horse-battery',
          refreshToken: b.session.refreshToken,
        })
        .expect(204);
      await http().post('/auth/refresh').send({ refreshToken: a.session.refreshToken }).expect(401);
      // The other user's session is not touched.
      await http().post('/auth/refresh').send({ refreshToken: b.session.refreshToken }).expect(200);
    });
  });

  it('documents the operations as signed-in, with their answers', async () => {
    const res = await http().get('/docs-json').expect(200);
    const paths = (
      res.body as {
        paths: Record<string, Record<string, { security: unknown[]; responses: object }>>;
      }
    ).paths;
    for (const [path, method] of [
      ['/me', 'get'],
      ['/me', 'patch'],
      ['/me/password', 'put'],
    ] as const) {
      const op = paths[path]![method]!;
      expect(op.security, `${method} ${path}`).toEqual([{ user: [] }]);
      expect(Object.keys(op.responses)).toContain('401');
    }
    expect(Object.keys(paths['/me']!.patch!.responses)).toEqual(
      expect.arrayContaining(['200', '400', '401', '412', '428']),
    );
  });
});
