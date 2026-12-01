import 'reflect-metadata';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import {
  type IdentityDatabase,
  SOME_HASH,
  startIdentityDatabase,
} from './support/identity-database.js';

// ADR 0022 §9: the service's role reads, adds and changes rows; nothing else.
describe('the identity_app role', () => {
  let db: IdentityDatabase;
  let app: pg.Client;

  beforeAll(async () => {
    db = await startIdentityDatabase();
    app = new pg.Client({ connectionString: db.appUrl });
    await app.connect();
  });

  afterAll(async () => {
    await app?.end();
    await db?.container.stop();
  });

  it('reads, adds and changes rows', async () => {
    const { rows } = await app.query<{ id: string }>(
      `INSERT INTO app_user (email, name, password_hash) VALUES ('a@example.test', 'A', $1)
       RETURNING id`,
      [SOME_HASH],
    );
    await app.query(`UPDATE app_user SET name = 'B' WHERE id = $1`, [rows[0]!.id]);
    const read = await app.query<{ name: string }>('SELECT name FROM app_user WHERE id = $1', [
      rows[0]!.id,
    ]);
    expect(read.rows[0]?.name).toBe('B');
  });

  it('has the same rights on every table', async () => {
    const { rows } = await app.query<{ table: string; rights: string }>(
      `SELECT tablename AS table,
              concat_ws(',',
                CASE WHEN has_table_privilege(tablename, 'SELECT') THEN 'select' END,
                CASE WHEN has_table_privilege(tablename, 'INSERT') THEN 'insert' END,
                CASE WHEN has_table_privilege(tablename, 'UPDATE') THEN 'update' END,
                CASE WHEN has_table_privilege(tablename, 'DELETE') THEN 'delete' END,
                CASE WHEN has_table_privilege(tablename, 'TRUNCATE') THEN 'truncate' END) AS rights
       FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
    );
    expect(rows.map((r) => r.table)).toEqual(['address', 'app_user', 'refresh_token']);
    for (const row of rows) expect(row.rights, row.table).toBe('select,insert,update');
  });

  it.each([
    ['delete rows', 'delete from refresh_token'],
    ['empty a table', 'truncate app_user'],
    ['drop a table', 'drop table address'],
    ['create a table', 'create table stolen (x int)'],
    ['change a table', 'alter table app_user add column x int'],
    ['read password hashes of roles', 'select rolpassword from pg_authid'],
    ['create a role', 'create role intruder'],
  ])('cannot %s', async (_what, sql) => {
    await expect(app.query(sql)).rejects.toThrow(/permission denied|must be owner/);
  });

  it('has a statement timeout and is not a superuser', async () => {
    const { rows } = await app.query<{ timeout: string; super: boolean }>(
      `select current_setting('statement_timeout') as timeout,
              (select rolsuper from pg_roles where rolname = current_user) as super`,
    );
    expect(rows[0]).toEqual({ timeout: '5s', super: false });
  });

  it('is the only role the service starts with: the owner is refused', async () => {
    process.env.IDENTITY_DATABASE_URL = db.ownerUrl;
    await expect(createApp()).rejects.toThrow(
      'IDENTITY_DATABASE_URL: connects as a superuser or the owner of the schema',
    );
  });
});
