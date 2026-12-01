import pg from 'pg';
import { DatagenError } from '../load.js';

// The local users (specs/007-identity research R-7): one admin and three customers, so a
// fresh machine can sign in and reach the admin API at once. Their passwords are public
// (README), so their hashes are kept here, made once by identity-service's own `Passwords`
// (argon2id, its parameters); identity-service's test checks them with the original.

export const LOCAL_PASSWORDS = {
  admin: 'local admin password',
  customer: 'local customer password',
} as const;

export interface LocalUser {
  email: string;
  name: string;
  role: 'admin' | 'customer';
  passwordHash: string;
}

const ADMIN_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$GvdUyb3LZOnoJesLiyCZ+A$NIggbhZXkY4rFLqoo7wrSArfYmM4kQra3m80z+JxQqM';
const CUSTOMER_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$Uq74Jf+imyGHocZZR0jb6A$R4SHrOQdWRn5+Gw/ziCjDyHrRE3E5ETuiSQw1g/0cNA';

export const LOCAL_USERS: readonly LocalUser[] = [
  {
    email: 'admin@master-commerce.test',
    name: 'Ada Admin',
    role: 'admin',
    passwordHash: ADMIN_HASH,
  },
  {
    email: 'jana@master-commerce.test',
    name: 'Jana Nováková',
    role: 'customer',
    passwordHash: CUSTOMER_HASH,
  },
  {
    email: 'petr@master-commerce.test',
    name: 'Petr Svoboda',
    role: 'customer',
    passwordHash: CUSTOMER_HASH,
  },
  {
    email: 'eva@master-commerce.test',
    name: 'Eva Horváthová',
    role: 'customer',
    passwordHash: CUSTOMER_HASH,
  },
];

/**
 * Writes the local users into the identity database as its owner (the role of
 * `db:migrate`). Run again, it puts back their names, passwords and roles; every other
 * account stays as it is. Answers how many users were written.
 */
export async function loadUsers(databaseUrl: string): Promise<number> {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const table = await client.query<{ name: string | null }>(
      `SELECT to_regclass('public.app_user')::text AS name`,
    );
    if (!table.rows[0]?.name) {
      throw new DatagenError(
        'the identity database is not migrated: run `pnpm --filter identity-service db:migrate` first',
      );
    }
    const values = LOCAL_USERS.map(
      (_, i) => `($${i * 4 + 1}, $${i * 4 + 2}, $${i * 4 + 3}, $${i * 4 + 4})`,
    );
    const written = await client.query(
      `INSERT INTO app_user (email, name, password_hash, role)
       VALUES ${values.join(', ')}
       ON CONFLICT (email) DO UPDATE SET
         name = EXCLUDED.name,
         password_hash = EXCLUDED.password_hash,
         role = EXCLUDED.role,
         updated_at = now(),
         version = app_user.version + 1`,
      LOCAL_USERS.flatMap((u) => [u.email, u.name, u.passwordHash, u.role]),
    );
    return written.rowCount ?? 0;
  } finally {
    await client.end();
  }
}
