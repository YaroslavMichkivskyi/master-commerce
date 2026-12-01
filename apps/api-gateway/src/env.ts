import { fileURLToPath } from 'node:url';
import { BaseEnv, EnvInt } from '@master-commerce/service-core';
import { IsBase64, IsInt, IsString, IsUrl, Max, Min, MinLength } from 'class-validator';

/**
 * The shared `.env` at the repo root, resolved from this file (`src/` or `dist/`), not
 * from the working directory: the app finds it however it is started.
 */
export const ROOT_ENV_FILE = fileURLToPath(new URL('../../../.env', import.meta.url));

/**
 * Settings of api-gateway; checked at start-up (FR-001). Unchecked, a mistyped value
 * would surface later as every request answering "catalog unavailable".
 */
export class GatewayEnv extends BaseEnv {
  @EnvInt()
  @IsInt()
  @Min(1)
  @Max(65_535)
  GATEWAY_PORT: number = 3001;

  @IsUrl(
    // Container names may have underscores (`catalog_service`); `URL` accepts them too.
    {
      protocols: ['http', 'https'],
      require_protocol: true,
      require_tld: false,
      allow_underscores: true,
    },
    { message: 'CATALOG_SERVICE_URL must be an http(s) URL' },
  )
  CATALOG_SERVICE_URL: string = 'http://localhost:3002';

  @IsUrl(
    {
      protocols: ['http', 'https'],
      require_protocol: true,
      require_tld: false,
      allow_underscores: true,
    },
    { message: 'IDENTITY_SERVICE_URL must be an http(s) URL' },
  )
  IDENTITY_SERVICE_URL: string = 'http://localhost:3003';

  @EnvInt()
  @IsInt()
  @Min(1)
  @Max(600_000)
  UPSTREAM_TIMEOUT_MS: number = 2000;

  /**
   * Checks access tokens (ADR 0026): base64 SPKI DER of the Ed25519 key whose private
   * half identity-service signs with. Not a secret; `docker compose up` makes the pair.
   */
  @IsBase64(undefined, { message: 'GATEWAY_JWT_PUBLIC_KEY must be base64' })
  GATEWAY_JWT_PUBLIC_KEY!: string;

  /**
   * The hops whose X-Forwarded-For the gateway believes (Express `trust proxy`): a
   * comma-separated list of `loopback`, `linklocal`, `uniquelocal`, addresses or CIDRs.
   * The sign-in limit counts the client address it gives (spec FR-022, research R-5);
   * a header from any other hop is ignored, so a client cannot pose as another address.
   */
  @IsString()
  @MinLength(1)
  GATEWAY_TRUSTED_PROXIES: string = 'loopback';
}
