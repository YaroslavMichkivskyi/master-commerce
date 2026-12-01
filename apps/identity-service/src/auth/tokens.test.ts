import { createPublicKey, generateKeyPairSync } from 'node:crypto';
import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  ACCESS_TOKEN_SECONDS,
} from '@master-commerce/dto';
import { readEd25519PrivateKey } from '@master-commerce/service-core';
import { decodeProtectedHeader, jwtVerify } from 'jose';
import { describe, expect, it } from 'vitest';
import { type IdentityEnv } from '../env.js';
import {
  AccessTokenSigner,
  newRefreshToken,
  REFRESH_TOKEN_DAYS,
  refreshTokenHash,
} from './tokens.js';

const privateValue = process.env.IDENTITY_JWT_PRIVATE_KEY!;
const env = { IDENTITY_JWT_PRIVATE_KEY: privateValue } as IdentityEnv;
const publicKey = createPublicKey(readEd25519PrivateKey(privateValue, 'K'));
const user = { id: '0193a7c2-5b1e-7c3d-9a57-1b2c3d4e5f60', role: 'customer' as const };

// ADR 0026, research R-2: an EdDSA JWT the gateway can check with the public key alone.
describe('AccessTokenSigner', () => {
  const tokens = new AccessTokenSigner(env);

  it('signs the user id and role, for 15 minutes, checkable with the public key', async () => {
    const now = new Date();
    const { token, expiresAt } = await tokens.sign(user, now);
    const { payload, protectedHeader } = await jwtVerify(token, publicKey, {
      issuer: ACCESS_TOKEN_ISSUER,
      audience: ACCESS_TOKEN_AUDIENCE,
      algorithms: ['EdDSA'],
      currentDate: now,
    });
    expect(protectedHeader).toMatchObject({ alg: 'EdDSA', typ: 'JWT' });
    expect(payload).toMatchObject({ sub: user.id, role: 'customer' });
    expect(payload.exp! - payload.iat!).toBe(ACCESS_TOKEN_SECONDS);
    expect(expiresAt.getTime()).toBe(payload.exp! * 1000);
    // Nothing else about the user travels in the token.
    expect(Object.keys(payload).sort()).toEqual(['aud', 'exp', 'iat', 'iss', 'role', 'sub']);
  });

  it('names the key by its thumbprint, the same for every token', async () => {
    const now = new Date();
    const a = decodeProtectedHeader((await tokens.sign(user, now)).token);
    const b = decodeProtectedHeader((await tokens.sign({ ...user, role: 'admin' }, now)).token);
    expect(a.kid).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(b.kid).toBe(a.kid);
  });

  it('is expired 15 minutes after the time it was signed at', async () => {
    const signedAt = new Date('2026-11-28T10:00:00Z');
    const { token } = await tokens.sign(user, signedAt);
    await expect(
      jwtVerify(token, publicKey, {
        currentDate: new Date(signedAt.getTime() + (ACCESS_TOKEN_SECONDS + 1) * 1000),
      }),
    ).rejects.toThrow(/exp/);
  });

  it('is refused by another key', async () => {
    const { token } = await tokens.sign(user, new Date());
    const other = generateKeyPairSync('ed25519').publicKey;
    await expect(jwtVerify(token, other)).rejects.toThrow(/signature/);
  });
});

it('stops the service on a key that is not an Ed25519 private key, naming the setting', () => {
  const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
    .privateKey.export({ format: 'der', type: 'pkcs8' })
    .toString('base64');
  expect(() => new AccessTokenSigner({ IDENTITY_JWT_PRIVATE_KEY: rsa } as IdentityEnv)).toThrow(
    /IDENTITY_JWT_PRIVATE_KEY: not an Ed25519 private key/,
  );
});

// research R-3, spec FR-012, FR-014.
describe('refresh tokens', () => {
  it('are 32 random bytes in base64url, stored only as their SHA-256', () => {
    const now = new Date('2026-11-28T10:00:00Z');
    const a = newRefreshToken(now);
    const b = newRefreshToken(now);
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.token).not.toBe(b.token);
    expect(a.hash).toHaveLength(32);
    expect(a.hash.equals(refreshTokenHash(a.token))).toBe(true);
    expect(a.hash.toString('base64url')).not.toBe(a.token);
  });

  it('live 30 days', () => {
    const now = new Date('2026-11-28T10:00:00Z');
    expect(newRefreshToken(now).expiresAt.getTime() - now.getTime()).toBe(
      REFRESH_TOKEN_DAYS * 24 * 3600 * 1000,
    );
  });
});
