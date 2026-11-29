import { createHash, createPublicKey, type KeyObject, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  ACCESS_TOKEN_ALGORITHM,
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  ACCESS_TOKEN_SECONDS,
  type AccessTokenClaims,
} from '@master-commerce/dto';
import { readEd25519PrivateKey } from '@master-commerce/service-core';
import { calculateJwkThumbprint, exportJWK, SignJWT } from 'jose';
import { IdentityEnv } from '../env.js';

// Access and refresh tokens (ADR 0026, research R-2, R-3). The access token's contract —
// issuer, audience, lifetime, claims — is shared with the gateway (@master-commerce/dto).

export const REFRESH_TOKEN_DAYS = 30;
/** The latest used refresh token of a sign-in may be used again this long (spec FR-012). */
export const REFRESH_GRACE_SECONDS = 30;

export interface SignedAccessToken {
  token: string;
  expiresAt: Date;
}

/** Signs access tokens; only identity-service holds the private key. */
@Injectable()
export class AccessTokenSigner {
  private readonly privateKey: KeyObject;
  /** Names the key in the token header, so a rotation can list two public keys. */
  private readonly keyId: Promise<string>;

  constructor(env: IdentityEnv) {
    this.privateKey = readEd25519PrivateKey(
      env.IDENTITY_JWT_PRIVATE_KEY,
      'IDENTITY_JWT_PRIVATE_KEY',
    );
    this.keyId = exportJWK(createPublicKey(this.privateKey)).then((jwk) =>
      calculateJwkThumbprint(jwk),
    );
  }

  async sign(
    user: { id: string; role: AccessTokenClaims['role'] },
    now: Date,
  ): Promise<SignedAccessToken> {
    const issuedAt = Math.floor(now.getTime() / 1000);
    const expiresAt = issuedAt + ACCESS_TOKEN_SECONDS;
    const claims: Omit<AccessTokenClaims, 'sub'> = { role: user.role };
    const token = await new SignJWT({ ...claims })
      .setProtectedHeader({ alg: ACCESS_TOKEN_ALGORITHM, typ: 'JWT', kid: await this.keyId })
      .setIssuer(ACCESS_TOKEN_ISSUER)
      .setAudience(ACCESS_TOKEN_AUDIENCE)
      .setSubject(user.id)
      .setIssuedAt(issuedAt)
      .setExpirationTime(expiresAt)
      .sign(this.privateKey);
    return { token, expiresAt: new Date(expiresAt * 1000) };
  }
}

export interface NewRefreshToken {
  /** Sent to the client, never stored. */
  token: string;
  /** Stored instead of the token (spec FR-014). */
  hash: Buffer;
  expiresAt: Date;
}

/** SHA-256 of a refresh token: enough for 256 random bits (research R-3). */
export function refreshTokenHash(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

export function newRefreshToken(now: Date): NewRefreshToken {
  const token = randomBytes(32).toString('base64url');
  return {
    token,
    hash: refreshTokenHash(token),
    expiresAt: new Date(now.getTime() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000),
  };
}
