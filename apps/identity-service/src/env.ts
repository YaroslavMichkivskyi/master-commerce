import { fileURLToPath } from 'node:url';
import { BaseEnv, EnvInt, Secret } from '@master-commerce/service-core';
import { IsBase64, IsInt, IsString, Matches, Max, Min, MinLength } from 'class-validator';

/**
 * The shared `.env` at the repo root, resolved from this file (`src/` or `dist/`), not
 * from the working directory: the app finds it however it is started.
 */
export const ROOT_ENV_FILE = fileURLToPath(new URL('../../../.env', import.meta.url));

/** Settings of identity-service; checked at start-up. */
export class IdentityEnv extends BaseEnv {
  @EnvInt()
  @IsInt()
  @Min(1)
  @Max(65_535)
  IDENTITY_PORT: number = 3003;

  @Secret()
  @IsString()
  @Matches(/^postgres(ql)?:\/\//, {
    message: 'IDENTITY_DATABASE_URL must be a postgres:// connection string',
  })
  IDENTITY_DATABASE_URL!: string;

  /** Signs access tokens (ADR 0026): base64 PKCS#8 DER of an Ed25519 key, made by `setup` on `docker compose up`. */
  @Secret()
  @IsBase64(undefined, { message: 'IDENTITY_JWT_PRIVATE_KEY must be base64' })
  IDENTITY_JWT_PRIVATE_KEY!: string;
}

/** Settings of the `db:migrate` step and the operator commands: the owner role. */
export class MigrateEnv extends BaseEnv {
  @Secret()
  @IsString()
  @Matches(/^postgres(ql)?:\/\//, {
    message: 'IDENTITY_MIGRATION_URL must be a postgres:// connection string',
  })
  IDENTITY_MIGRATION_URL!: string;

  @Secret()
  @IsString()
  @MinLength(12)
  IDENTITY_APP_PASSWORD!: string;
}
