import {
  createHash,
  createPrivateKey,
  createPublicKey,
  type KeyObject,
  randomBytes,
} from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InvalidConfigError } from '@master-commerce/service-core';
import { type Role } from '@master-commerce/dto';
import { calculateJwkThumbprint, exportJWK, SignJWT } from 'jose';
import { IdentityEnv } from '../env.js';

// Access and refresh tokens (ADR 0026, research R-2, R-3).

export const TOKEN_ISSUER = 'master-commerce-identity';
export const TOKEN_AUDIENCE = 'master-commerce';
export const ACCESS_TOKEN_SECONDS = 15 * 60;
export const REFRESH_TOKEN_DAYS = 30;
/** The latest used refresh token of a sign-in may be used again this long (spec FR-012). */
export const REFRESH_GRACE_SECONDS = 30;

/** The private key from its `.env` value: base64 PKCS#8 DER of an Ed25519 key. */
export function readPrivateKey(value: string): KeyObject {
  let key: KeyObject | undefined;
  try {
    key = createPrivateKey({ key: Buffer.from(value, 'base64'), format: 'der', type: 'pkcs8' });
  } catch {
    // not a key: reported below
  }
  if (!key || key.asymmetricKeyType !== 'ed25519') {
    throw new InvalidConfigError(
      'Invalid configuration, the service cannot start:\n' +
        '  IDENTITY_JWT_PRIVATE_KEY: not an Ed25519 private key (base64 PKCS#8 DER); ' +
        '`pnpm dev` makes a local one in .env',
    );
  }
  return key;
}

export interface SignedAccessToken {
  token: string;
  expiresAt: Date;
}

@Injectable()
export class AccessTokens {
  private readonly privateKey: KeyObject;
  /** Names the key in the token header, so a rotation can list two public keys. */
  private readonly keyId: Promise<string>;

  constructor(env: IdentityEnv) {
    this.privateKey = readPrivateKey(env.IDENTITY_JWT_PRIVATE_KEY);
    this.keyId = exportJWK(createPublicKey(this.privateKey)).then((jwk) =>
      calculateJwkThumbprint(jwk),
    );
  }

  async sign(user: { id: string; role: Role }, now: Date): Promise<SignedAccessToken> {
    const issuedAt = Math.floor(now.getTime() / 1000);
    const expiresAt = issuedAt + ACCESS_TOKEN_SECONDS;
    const token = await new SignJWT({ role: user.role })
      .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT', kid: await this.keyId })
      .setIssuer(TOKEN_ISSUER)
      .setAudience(TOKEN_AUDIENCE)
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
