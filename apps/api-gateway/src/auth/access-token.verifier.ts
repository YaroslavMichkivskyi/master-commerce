import { type KeyObject } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  ACCESS_TOKEN_ALGORITHM,
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  ROLES,
  type Role,
} from '@master-commerce/dto';
import { type AuthenticatedUser, readEd25519PublicKey } from '@master-commerce/service-core';
import { errors, jwtVerify } from 'jose';
import { GatewayEnv } from '../env.js';

// Checking access tokens in the gateway (ADR 0026, research R-2): the signature with the
// public key alone, the issuer, the audience, the expiry. No call to identity. The
// token's contract is shared with identity-service (@master-commerce/dto).

/** Clocks of identity and the gateway may differ this much. */
export const CLOCK_TOLERANCE_SECONDS = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Why a token was refused; the answer says no more than "invalid" or "expired". */
export class InvalidTokenError extends Error {
  constructor(readonly expired: boolean) {
    super(expired ? 'The access token has expired' : 'The access token is not valid');
  }
}

/** Checks access tokens; the gateway holds only the public key. */
@Injectable()
export class AccessTokenVerifier {
  private readonly publicKey: KeyObject;

  constructor(env: GatewayEnv) {
    this.publicKey = readEd25519PublicKey(env.GATEWAY_JWT_PUBLIC_KEY, 'GATEWAY_JWT_PUBLIC_KEY');
  }

  /** The user a token was issued to; throws `InvalidTokenError` for anything else. */
  async verify(token: string): Promise<AuthenticatedUser> {
    try {
      const { payload } = await jwtVerify(token, this.publicKey, {
        algorithms: [ACCESS_TOKEN_ALGORITHM],
        issuer: ACCESS_TOKEN_ISSUER,
        audience: ACCESS_TOKEN_AUDIENCE,
        clockTolerance: CLOCK_TOLERANCE_SECONDS,
        requiredClaims: ['sub', 'exp', 'iat'],
      });
      const { sub, role } = payload;
      if (typeof sub !== 'string' || !UUID.test(sub)) throw new InvalidTokenError(false);
      if (typeof role !== 'string' || !(ROLES as readonly string[]).includes(role)) {
        throw new InvalidTokenError(false);
      }
      return { id: sub.toLowerCase(), role: role as Role };
    } catch (error) {
      if (error instanceof InvalidTokenError) throw error;
      throw new InvalidTokenError(error instanceof errors.JWTExpired);
    }
  }
}
