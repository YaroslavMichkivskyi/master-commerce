import 'reflect-metadata';
import { DatagenError, LOCAL_PASSWORDS, LOCAL_USERS, loadUsers } from 'datagen';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Passwords } from '../src/auth/passwords.js';
import { type IdentityDatabase, startIdentityDatabase } from './support/identity-database.js';

// The local users of the data generator (research R-7, T016): loaded into a migrated
// database, their documented passwords pass this service's own check, and a second run
// puts back what was changed.

let db: IdentityDatabase;
const passwords = new Passwords();

async function rows() {
  const client = new pg.Client({ connectionString: db.ownerUrl });
  await client.connect();
  try {
    const result = await client.query<{
      email: string;
      name: string;
      role: string;
      password_hash: string;
      version: number;
    }>('SELECT email, name, role, password_hash, version FROM app_user ORDER BY email');
    return result.rows;
  } finally {
    await client.end();
  }
}

async function exec(url: string, statement: string) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

beforeAll(async () => {
  db = await startIdentityDatabase();
}, 120_000);

afterAll(async () => {
  await db?.container.stop();
});

describe('datagen → identity', () => {
  it('writes one admin and three customers whose documented passwords sign in', async () => {
    expect(await loadUsers(db.ownerUrl)).toBe(4);
    const stored = await rows();
    expect(stored.map((r) => [r.email, r.role])).toEqual(
      LOCAL_USERS.map((u) => [u.email, u.role]).sort(([a], [b]) => a!.localeCompare(b!)),
    );
    for (const row of stored) {
      const password = LOCAL_PASSWORDS[row.role as 'admin' | 'customer'];
      expect(await passwords.verify(row.password_hash, password), row.email).toBe(true);
      expect(await passwords.verify(row.password_hash, 'a wrong password')).toBe(false);
      expect(passwords.needsRehash(row.password_hash), row.email).toBe(false);
    }
  });

  it('run again, puts back a changed role and password and leaves other accounts', async () => {
    await exec(
      db.ownerUrl,
      `UPDATE app_user SET role = 'admin', password_hash = '$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHQ$aGFzaGhhc2hoYXNoaGFzaA'
       WHERE email = 'jana@master-commerce.test'`,
    );
    await exec(
      db.ownerUrl,
      `INSERT INTO app_user (email, name, password_hash, role)
       VALUES ('someone@example.test', 'Someone', '$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHQ$aGFzaGhhc2hoYXNoaGFzaA', 'customer')`,
    );

    expect(await loadUsers(db.ownerUrl)).toBe(4);
    const stored = await rows();
    expect(stored).toHaveLength(5);
    const jana = stored.find((r) => r.email === 'jana@master-commerce.test')!;
    expect(jana.role).toBe('customer');
    expect(await passwords.verify(jana.password_hash, LOCAL_PASSWORDS.customer)).toBe(true);
    expect(jana.version).toBeGreaterThan(1);
    expect(stored.some((r) => r.email === 'someone@example.test')).toBe(true);
  });

  it('refuses a database that is not migrated', async () => {
    await exec(db.ownerUrl, 'CREATE DATABASE empty');
    const empty = new URL(db.ownerUrl);
    empty.pathname = '/empty';
    await expect(loadUsers(empty.toString())).rejects.toThrow(DatagenError);
  });
});
