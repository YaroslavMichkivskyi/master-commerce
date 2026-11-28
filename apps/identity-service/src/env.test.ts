import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadEnv } from '@master-commerce/service-core';
import { describe, expect, it } from 'vitest';
import { IdentityEnv, MigrateEnv, ROOT_ENV_FILE } from './env.js';

describe('ROOT_ENV_FILE', () => {
  it('points at the repo root whatever the working directory is', () => {
    expect(existsSync(join(dirname(ROOT_ENV_FILE), 'pnpm-workspace.yaml'))).toBe(true);
    expect(ROOT_ENV_FILE.endsWith('.env')).toBe(true);
  });
});

describe('IdentityEnv', () => {
  const IDENTITY_DATABASE_URL = 'postgres://u:p@localhost:55432/identity';

  it('defaults the port and reads a set one', () => {
    expect(loadEnv(IdentityEnv, undefined, { IDENTITY_DATABASE_URL }).IDENTITY_PORT).toBe(3003);
    expect(
      loadEnv(IdentityEnv, undefined, { IDENTITY_DATABASE_URL, IDENTITY_PORT: '4003' })
        .IDENTITY_PORT,
    ).toBe(4003);
  });

  it('stops when the database URL is missing or not postgres, never showing it', () => {
    expect(() => loadEnv(IdentityEnv, undefined, {})).toThrow('IDENTITY_DATABASE_URL');
    expect(() =>
      loadEnv(IdentityEnv, undefined, { IDENTITY_DATABASE_URL: 'mysql://u:secret@h/db' }),
    ).toThrow(/IDENTITY_DATABASE_URL[^\n]*value hidden/);
  });

  it.each(['', 'abc', '0', '70000', '3003.5'])('stops on IDENTITY_PORT=%j', (value) => {
    expect(() =>
      loadEnv(IdentityEnv, undefined, { IDENTITY_DATABASE_URL, IDENTITY_PORT: value }),
    ).toThrow('IDENTITY_PORT');
  });
});

describe('MigrateEnv', () => {
  it('needs the owner URL and an app password of at least 12 characters', () => {
    const IDENTITY_MIGRATION_URL = 'postgres://identity:x@localhost:55432/identity';
    expect(() => loadEnv(MigrateEnv, undefined, { IDENTITY_MIGRATION_URL })).toThrow(
      'IDENTITY_APP_PASSWORD',
    );
    expect(() =>
      loadEnv(MigrateEnv, undefined, { IDENTITY_MIGRATION_URL, IDENTITY_APP_PASSWORD: 'short' }),
    ).toThrow('IDENTITY_APP_PASSWORD');
    expect(
      loadEnv(MigrateEnv, undefined, {
        IDENTITY_MIGRATION_URL,
        IDENTITY_APP_PASSWORD: 'long-enough-password',
      }).IDENTITY_MIGRATION_URL,
    ).toBe(IDENTITY_MIGRATION_URL);
  });
});
