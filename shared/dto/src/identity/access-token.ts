import type { Role } from './identity.dto.js';

// The access token as identity-service issues it and api-gateway checks it (ADR 0026,
// TASK-7 research R-2): one contract, so the two can never drift apart.

/** `iss` of every access token. */
export const ACCESS_TOKEN_ISSUER = 'master-commerce-identity';
/** `aud` of every access token. */
export const ACCESS_TOKEN_AUDIENCE = 'master-commerce';
/** An access token lives 15 minutes (spec FR-011). */
export const ACCESS_TOKEN_SECONDS = 15 * 60;
/** The signing algorithm: Ed25519. */
export const ACCESS_TOKEN_ALGORITHM = 'EdDSA';

/** The claims of our own beside `iss`, `aud`, `iat` and `exp`. */
export interface AccessTokenClaims {
  /** The user id. */
  sub: string;
  role: Role;
}
