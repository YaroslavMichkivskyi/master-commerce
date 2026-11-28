import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createPool, MIGRATIONS_FOLDER } from './database.js';

/** The role the service runs as; created by migration 0001 (ADR 0022 §9). */
export const APP_ROLE = 'identity_app';

/**
 * The `db:migrate` step, run with the owner role before the service starts: pending
 * migrations, then the app role's password and login (a password never goes into a
 * committed migration). No seed: accounts come from sign-up, the operator command and
 * the data generator.
 */
export async function migrateDatabase(ownerUrl: string, appPassword: string): Promise<void> {
  const pool = createPool(ownerUrl);
  try {
    await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS_FOLDER });
    // ALTER ROLE takes no bind parameters: format() quotes the password as a literal.
    const { rows } = await pool.query<{ sql: string }>('SELECT format($1::text, $2::text) AS sql', [
      `ALTER ROLE ${APP_ROLE} WITH LOGIN PASSWORD %L`,
      appPassword,
    ]);
    await pool.query(rows[0]!.sql);
  } finally {
    await pool.end();
  }
}
