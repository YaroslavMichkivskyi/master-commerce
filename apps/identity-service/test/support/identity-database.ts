import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { APP_ROLE, migrateDatabase } from '../../src/db/migrate.js';

export const APP_PASSWORD = 'identity_app_test_password';

export interface IdentityDatabase {
  container: StartedPostgreSqlContainer;
  /** The owner (the container's superuser): what `db:migrate` uses. */
  ownerUrl: string;
  /** `identity_app`: what the service uses, as in production (ADR 0022 §9). */
  appUrl: string;
}

/** A fresh PostgreSQL, migrated by the `db:migrate` step. */
export async function startIdentityDatabase(): Promise<IdentityDatabase> {
  const container = await new PostgreSqlContainer('postgres:17.11-alpine').start();
  const ownerUrl = container.getConnectionUri();
  await migrateDatabase(ownerUrl, APP_PASSWORD);
  const app = new URL(ownerUrl);
  app.username = APP_ROLE;
  app.password = APP_PASSWORD;
  return { container, ownerUrl, appUrl: app.toString() };
}

/** A valid argon2id PHC string for rows written by tests; never verified against. */
export const SOME_HASH = '$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHQ$aGFzaGhhc2hoYXNoaGFzaA';
