import 'reflect-metadata';
import { InvalidConfigError, loadEnv } from '@master-commerce/service-core';
import { MigrateEnv, ROOT_ENV_FILE } from './env.js';
import { setRole } from './users/role-command.js';

// `pnpm --filter identity-service user:role <email> <customer|admin>`.
try {
  const env = loadEnv(MigrateEnv, ROOT_ENV_FILE);
  const result = await setRole(process.argv.slice(2), env.IDENTITY_MIGRATION_URL);
  (result.code === 0 ? console.log : console.error)(result.message);
  process.exit(result.code);
} catch (error) {
  console.error(error instanceof InvalidConfigError ? error.message : error);
  process.exit(1);
}
