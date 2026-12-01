import 'reflect-metadata';
import { type Server } from 'node:http';
import { type INestApplication } from '@nestjs/common';
import type { AddressDto, AddressListDto, SessionDto } from '@master-commerce/dto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { type IdentityDatabase, startIdentityDatabase } from './support/identity-database.js';

// specs/007-identity: US-4, FR-015, FR-016; test cases TC-14…TC-18.
describe('/me/addresses', () => {
  let db: IdentityDatabase;
  let app: INestApplication;
  let owner: pg.Client;
  let n = 0;

  const http = () => request(app.getHttpServer() as Server);
  const ostrava = {
    fullName: 'Jan Novak',
    phone: '+420 601 234 567',
    country: 'CZ',
    city: 'Ostrava',
    postalCode: '702 00',
    line1: 'Nadrazni 1',
  };
  const berlin = { ...ostrava, country: 'DE', city: 'Berlin', postalCode: '10115' };

  /** A new account, and requests as the gateway sends them for it. */
  async function customer() {
    const res = await http()
      .post('/auth/sign-up')
      .send({ email: `a${String(++n)}@example.test`, password: 'correct-horse', name: 'Jan' })
      .expect(201);
    const { user } = res.body as SessionDto;
    const as = (req: request.Test) => req.set('X-User-Id', user.id).set('X-User-Role', user.role);
    const add = async (body: object) =>
      (await as(http().post('/me/addresses')).send(body).expect(201)).body as AddressDto;
    const list = async () =>
      ((await as(http().get('/me/addresses')).expect(200)).body as AddressListDto).items;
    const patch = (a: AddressDto, body: object) =>
      as(http().patch(`/me/addresses/${a.id}`))
        .set('If-Match', `"${String(a.version)}"`)
        .send(body);
    const remove = (a: AddressDto) =>
      as(http().delete(`/me/addresses/${a.id}`)).set('If-Match', `"${String(a.version)}"`);
    return { user, as, add, list, patch, remove };
  }

  beforeAll(async () => {
    db = await startIdentityDatabase();
    process.env.IDENTITY_DATABASE_URL = db.appUrl;
    app = await createApp();
    await app.init();
    owner = new pg.Client({ connectionString: db.ownerUrl });
    await owner.connect();
  });

  afterAll(async () => {
    await owner?.end();
    await app?.close();
    await db?.container.stop();
  });

  it('answers 401 without a user', async () => {
    await http().get('/me/addresses').expect(401);
    await http().post('/me/addresses').send(ostrava).expect(401);
  });

  it('makes the first address the default and normalises the phone (TC-14)', async () => {
    const c = await customer();
    const a = await c.add(ostrava);
    expect(a).toMatchObject({ isDefault: true, phone: '+420601234567', line2: null, version: 1 });
    const b = await c.add(berlin);
    expect(b.isDefault).toBe(false);
    expect((await c.list()).map((x) => [x.city, x.isDefault])).toEqual([
      ['Ostrava', true],
      ['Berlin', false],
    ]);
  });

  it('moves the default with isDefault: true, on create and on change (TC-14)', async () => {
    const c = await customer();
    await c.add(ostrava);
    const b = await c.add({ ...berlin, isDefault: true });
    expect(b.isDefault).toBe(true);
    let items = await c.list();
    expect(items.filter((x) => x.isDefault).map((x) => x.city)).toEqual(['Berlin']);
    const ostravaNow = items.find((x) => x.city === 'Ostrava')!;
    const res = await c.patch(ostravaNow, { isDefault: true }).expect(200);
    expect((res.body as AddressDto).isDefault).toBe(true);
    items = await c.list();
    expect(items.map((x) => [x.city, x.isDefault])).toEqual([
      ['Ostrava', true],
      ['Berlin', false],
    ]);
  });

  it('refuses to take the default away by isDefault: false', async () => {
    const c = await customer();
    const a = await c.add(ostrava);
    await c.patch(a, { isDefault: false }).expect(400);
  });

  it('gives the default to the newest remaining address when it is deleted (TC-15)', async () => {
    const c = await customer();
    const a = await c.add(ostrava);
    await c.add(berlin);
    const third = await c.add({ ...berlin, city: 'Munich', postalCode: '80331' });
    await c.remove(a).expect(204);
    const items = await c.list();
    expect(items.map((x) => [x.city, x.isDefault])).toEqual([
      ['Munich', true],
      ['Berlin', false],
    ]);
    expect(items[0]!.id).toBe(third.id);
    const { rows } = await owner.query<{ deleted: boolean; is_default: boolean }>(
      `SELECT deleted_at IS NOT NULL AS deleted, is_default FROM address WHERE id = $1`,
      [a.id],
    );
    expect(rows[0]).toEqual({ deleted: true, is_default: false }); // soft, as ADR 0022 §3
  });

  it('changes fields; null clears the second line; stale and missing If-Match refused', async () => {
    const c = await customer();
    const a = await c.add({ ...ostrava, line2: 'Flat 4' });
    const res = await c.patch(a, { city: 'Brno', postalCode: '602 00', line2: null }).expect(200);
    const changed = res.body as AddressDto;
    expect(changed).toMatchObject({ city: 'Brno', line2: null, version: 2 });
    expect(res.headers.etag).toBe('"2"');
    await c.patch(a, { city: 'Lost' }).expect(412);
    await c
      .as(http().patch(`/me/addresses/${a.id}`))
      .send({ city: 'X' })
      .expect(428);
    await c.as(http().delete(`/me/addresses/${a.id}`)).expect(428);
  });

  it('names every bad field and keeps the address as it was (TC-16)', async () => {
    const c = await customer();
    const res = await c
      .as(http().post('/me/addresses'))
      .send({ ...ostrava, phone: '12345', country: 'US', city: '' })
      .expect(400);
    const fields = (res.body as { errors: { field: string }[] }).errors.map((e) => e.field);
    expect(fields.sort()).toEqual(['city', 'country', 'phone']);
    expect(await c.list()).toEqual([]);
  });

  it('keeps at most 10 addresses (TC-17)', async () => {
    const c = await customer();
    for (let i = 0; i < 10; i++) await c.add({ ...ostrava, line1: `Nadrazni ${String(i + 1)}` });
    const res = await c.as(http().post('/me/addresses')).send(ostrava).expect(409);
    expect(res.body).toMatchObject({ status: 409 });
    // A deleted one frees its place.
    const items = await c.list();
    await c.remove(items[3]!).expect(204);
    await c.add(ostrava);
  });

  it("answers 404 for another user's address and leaves it alone (TC-18, FR-016)", async () => {
    const owner1 = await customer();
    const other = await customer();
    const a = await owner1.add(ostrava);
    await other
      .as(http().patch(`/me/addresses/${a.id}`))
      .set('If-Match', '"1"')
      .send({ city: 'X' })
      .expect(404);
    await other
      .as(http().delete(`/me/addresses/${a.id}`))
      .set('If-Match', '"1"')
      .expect(404);
    expect(await other.list()).toEqual([]);
    expect((await owner1.list())[0]).toMatchObject({ city: 'Ostrava', version: 1 });
  });

  it('answers 400 for an id that is not a UUID', async () => {
    const c = await customer();
    await c.as(http().patch('/me/addresses/42')).set('If-Match', '"1"').send({}).expect(400);
  });

  it('leaves exactly one default when two addresses are made the default at once', async () => {
    const c = await customer();
    const a = await c.add(ostrava);
    const b = await c.add(berlin);
    const c3 = await c.add({ ...berlin, city: 'Munich', postalCode: '80331' });
    const results = await Promise.all([
      c.patch(b, { isDefault: true }),
      c.patch(c3, { isDefault: true }),
    ]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    const defaults = (await c.list()).filter((x) => x.isDefault);
    expect(defaults).toHaveLength(1);
    expect(defaults[0]!.id).not.toBe(a.id);
  });

  it('documents the operations as signed-in', async () => {
    const res = await http().get('/docs-json').expect(200);
    const paths = (res.body as { paths: Record<string, Record<string, { security: unknown[] }>> })
      .paths;
    expect(paths['/me/addresses']!.get!.security).toEqual([{ user: [] }]);
    expect(paths['/me/addresses/{id}']!.delete!.security).toEqual([{ user: [] }]);
  });
});
