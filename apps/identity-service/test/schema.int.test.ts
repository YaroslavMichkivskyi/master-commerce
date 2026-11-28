import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrateDatabase } from '../src/db/migrate.js';
import {
  APP_PASSWORD,
  type IdentityDatabase,
  SOME_HASH,
  startIdentityDatabase,
} from './support/identity-database.js';

/** The error code PostgreSQL gives `sql`, or `null` if it succeeds. */
async function errorCode(client: pg.Client, sql: string, values: unknown[] = []) {
  await client.query('SAVEPOINT attempt');
  try {
    await client.query(sql, values);
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? 'unknown';
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT attempt');
  }
}

const CHECK = '23514';
const UNIQUE = '23505';
const FK = '23503';

// specs/007-identity/data-model.md: the rules the database holds by itself.
describe('the identity schema', () => {
  let db: IdentityDatabase;
  let owner: pg.Client;
  let userId: string;

  const user = (email: string, extra = '') =>
    owner.query<{ id: string }>(
      `INSERT INTO app_user (email, name, password_hash${extra ? ', role' : ''})
       VALUES ($1, 'Test', $2${extra ? `, '${extra}'` : ''}) RETURNING id`,
      [email, SOME_HASH],
    );

  const addressSql = `INSERT INTO address (user_id, full_name, phone, country, city, postal_code, line1, line2, is_default)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`;
  const address = (overrides: Partial<Record<string, unknown>> = {}) => {
    const row = {
      fullName: 'Jan Novak',
      phone: '+420601234567',
      country: 'CZ',
      city: 'Ostrava',
      postalCode: '702 00',
      line1: 'Nadrazni 1',
      line2: null,
      isDefault: false,
      ...overrides,
    };
    return [userId, ...Object.values(row)];
  };

  beforeAll(async () => {
    db = await startIdentityDatabase();
    owner = new pg.Client({ connectionString: db.ownerUrl });
    await owner.connect();
    await owner.query('BEGIN');
    userId = (await user('jan@example.test')).rows[0]!.id;
  });

  afterAll(async () => {
    await owner?.query('ROLLBACK');
    await owner?.end();
    await db?.container.stop();
  });

  it('applies every migration once; a second run changes nothing', async () => {
    const before = await owner.query<{ n: string }>(
      'SELECT count(*) AS n FROM drizzle.__drizzle_migrations',
    );
    expect(before.rows[0]?.n).toBe('3');
    await migrateDatabase(db.ownerUrl, APP_PASSWORD);
    const after = await owner.query<{ n: string }>(
      'SELECT count(*) AS n FROM drizzle.__drizzle_migrations',
    );
    expect(after.rows[0]?.n).toBe('3');
  });

  it('gives new users a version 7 id, the customer role and version 1', async () => {
    const { rows } = await owner.query<{ id: string; role: string; version: number }>(
      'SELECT id, role, version FROM app_user WHERE id = $1',
      [userId],
    );
    expect(rows[0]?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab]/);
    expect(rows[0]).toMatchObject({ role: 'customer', version: 1 });
  });

  describe('app_user', () => {
    it.each([
      ['an e-mail with capitals', 'Jan2@example.test', CHECK],
      ['an e-mail with spaces around', ' jan2@example.test', CHECK],
      ['an e-mail without @', 'jan.example.test', CHECK],
      ['a taken e-mail', 'jan@example.test', UNIQUE],
    ])('refuses %s', async (_what, email, code) => {
      expect(
        await errorCode(
          owner,
          `INSERT INTO app_user (email, name, password_hash) VALUES ($1, 'X', $2)`,
          [email, SOME_HASH],
        ),
      ).toBe(code);
    });

    it.each([
      ['an empty name', `name = ''`],
      ['a name with spaces around', `name = ' Jan'`],
      ['a name over 100 characters', `name = repeat('a', 101)`],
      ['a password that is not an argon2id hash', `password_hash = 'plain-password'`],
      ['an unknown role', `role = 'root'`],
      ['version 0', 'version = 0'],
    ])('refuses %s', async (_what, set) => {
      expect(await errorCode(owner, `UPDATE app_user SET ${set} WHERE id = $1`, [userId])).toBe(
        CHECK,
      );
    });

    it('accepts the admin role', async () => {
      expect(
        await errorCode(owner, `UPDATE app_user SET role = 'admin' WHERE id = $1`, [userId]),
      ).toBeNull();
    });
  });

  describe('refresh_token', () => {
    const insert = `INSERT INTO refresh_token (user_id, family_id, token_hash, expires_at)
      VALUES ($1, uuid_v7(), $2, now() + interval '30 days')`;

    it('keeps 32-byte hashes, each once', async () => {
      const hash = Buffer.alloc(32, 7);
      expect(await errorCode(owner, insert, [userId, hash])).toBeNull();
      await owner.query(insert, [userId, hash]);
      expect(await errorCode(owner, insert, [userId, hash])).toBe(UNIQUE);
      expect(await errorCode(owner, insert, [userId, Buffer.alloc(31, 1)])).toBe(CHECK);
    });

    it('refuses an expiry before the issue and a use before the issue', async () => {
      expect(
        await errorCode(
          owner,
          `INSERT INTO refresh_token (user_id, family_id, token_hash, expires_at)
           VALUES ($1, uuid_v7(), $2, now() - interval '1 second')`,
          [userId, Buffer.alloc(32, 2)],
        ),
      ).toBe(CHECK);
      expect(
        await errorCode(
          owner,
          `INSERT INTO refresh_token (user_id, family_id, token_hash, expires_at, used_at)
           VALUES ($1, uuid_v7(), $2, now() + interval '1 day', now() - interval '1 day')`,
          [userId, Buffer.alloc(32, 3)],
        ),
      ).toBe(CHECK);
    });

    it('belongs to an existing user', async () => {
      expect(
        await errorCode(owner, insert, [
          '00000000-0000-7000-8000-000000000000',
          Buffer.alloc(32, 4),
        ]),
      ).toBe(FK);
    });
  });

  describe('address', () => {
    it('takes a valid address, also with a second line', async () => {
      expect(await errorCode(owner, addressSql, address())).toBeNull();
      expect(await errorCode(owner, addressSql, address({ line2: 'Flat 4' }))).toBeNull();
    });

    it.each([
      ['a phone without +', { phone: '420601234567' }],
      ['a too short phone', { phone: '+42012' }],
      ['a country outside the EU', { country: 'US' }],
      ['the United Kingdom', { country: 'GB' }],
      ['a lower-case country', { country: 'cz' }],
      ['an empty city', { city: '' }],
      ['a name with spaces around', { fullName: ' Jan' }],
      ['a malformed postal code', { postalCode: '#1' }],
      ['an empty second line', { line2: '' }],
      ['a line over 200 characters', { line1: 'a'.repeat(201) }],
    ])('refuses %s', async (_what, overrides) => {
      expect(await errorCode(owner, addressSql, address(overrides))).toBe(CHECK);
    });

    it('keeps at most one live default per user; a deleted address is never the default', async () => {
      await owner.query('SAVEPOINT defaults');
      await owner.query(addressSql, address({ isDefault: true }));
      expect(await errorCode(owner, addressSql, address({ isDefault: true }))).toBe(UNIQUE);
      expect(
        await errorCode(
          owner,
          `UPDATE address SET deleted_at = now() WHERE user_id = $1 AND is_default`,
          [userId],
        ),
      ).toBe(CHECK);
      await owner.query('ROLLBACK TO SAVEPOINT defaults');
    });

    it('belongs to an existing user', async () => {
      const values = address();
      values[0] = '00000000-0000-7000-8000-000000000000';
      expect(await errorCode(owner, addressSql, values)).toBe(FK);
    });
  });
});
