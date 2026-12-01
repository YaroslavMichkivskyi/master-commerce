import 'reflect-metadata';
import { type Server } from 'node:http';
import { type INestApplication } from '@nestjs/common';
import type { SessionDto } from '@master-commerce/dto';
import { decodeJwt } from 'jose';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { setRole, USAGE } from '../src/users/role-command.js';
import { type IdentityDatabase, startIdentityDatabase } from './support/identity-database.js';

// spec FR-005, research R-7: an admin is made only by the operator command.
describe('the user:role command', () => {
  let db: IdentityDatabase;
  let app: INestApplication;
  let owner: pg.Client;
  let session: SessionDto;

  const http = () => request(app.getHttpServer() as Server);
  const roleIn = (s: SessionDto) => decodeJwt(s.accessToken).role;

  beforeAll(async () => {
    db = await startIdentityDatabase();
    process.env.IDENTITY_DATABASE_URL = db.appUrl;
    app = await createApp();
    await app.init();
    owner = new pg.Client({ connectionString: db.ownerUrl });
    await owner.connect();
    session = (
      await http()
        .post('/auth/sign-up')
        .send({ email: 'staff@example.test', password: 'correct-horse', name: 'Staff' })
        .expect(201)
    ).body as SessionDto;
  });

  afterAll(async () => {
    await owner?.end();
    await app?.close();
    await db?.container.stop();
  });

  it('makes an account admin; the next refresh carries the role', async () => {
    const result = await setRole([' Staff@Example.test ', 'admin'], db.ownerUrl);
    expect(result.code).toBe(0);
    expect(result.message).toContain('staff@example.test is now admin');
    expect(roleIn(session)).toBe('customer'); // the token out keeps its role
    const refreshed = (
      await http().post('/auth/refresh').send({ refreshToken: session.refreshToken }).expect(200)
    ).body as SessionDto;
    expect(roleIn(refreshed)).toBe('admin');
    expect(refreshed.user.role).toBe('admin');
    session = refreshed;
  });

  it('takes the role back, recording no user as the author', async () => {
    expect((await setRole(['staff@example.test', 'customer'], db.ownerUrl)).code).toBe(0);
    const { rows } = await owner.query<{ role: string; updated_by: string | null }>(
      `SELECT role, updated_by FROM app_user WHERE email = 'staff@example.test'`,
    );
    expect(rows[0]).toEqual({ role: 'customer', updated_by: null });
    const refreshed = (
      await http().post('/auth/refresh').send({ refreshToken: session.refreshToken }).expect(200)
    ).body as SessionDto;
    expect(roleIn(refreshed)).toBe('customer');
  });

  it('answers 1 for an e-mail no account has, changing nothing', async () => {
    const result = await setRole(['nobody@example.test', 'admin'], db.ownerUrl);
    expect(result).toEqual({ code: 1, message: 'No account has the e-mail nobody@example.test' });
  });

  it.each([
    [[]],
    [['staff@example.test']],
    [['staff@example.test', 'root']],
    [['a', 'admin', 'x']],
  ])('answers 2 with the usage for %j', async (args) => {
    expect(await setRole(args, db.ownerUrl)).toEqual({ code: 2, message: USAGE });
  });

  it('is the only way to admin: sign-up never makes one', async () => {
    await http()
      .post('/auth/sign-up')
      .send({ email: 'sneaky@example.test', password: 'correct-horse', name: 'S', role: 'admin' })
      .expect(400);
    const { rows } = await owner.query(`SELECT 1 FROM app_user WHERE role = 'admin'`);
    expect(rows).toHaveLength(0);
  });
});
