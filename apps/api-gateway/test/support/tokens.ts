import { createPrivateKey, generateKeyPairSync, type KeyObject } from 'node:crypto';
import {
  ACCESS_TOKEN_ALGORITHM,
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
} from '@master-commerce/dto';
import { SignJWT } from 'jose';

// Access tokens as identity-service signs them (ADR 0026), and the ways a token can be
// wrong — for every test that goes in through the gateway's door: the gateway's own and
// catalog-service's end-to-end test, which imports this file by path.

export const USER_ID = '0193a7c2-5b1e-7c3d-9a57-1b2c3d4e5f60';

/**
 * The private key of the run. The gateway's vitest.setup.ts makes the pair; another
 * package's test gets one made here, the public half put where the gateway reads it.
 */
function signingKey(): KeyObject {
  if (!process.env.TEST_JWT_PRIVATE_KEY) {
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    process.env.TEST_JWT_PRIVATE_KEY = privateKey
      .export({ format: 'der', type: 'pkcs8' })
      .toString('base64');
    process.env.GATEWAY_JWT_PUBLIC_KEY = publicKey
      .export({ format: 'der', type: 'spki' })
      .toString('base64');
  }
  return createPrivateKey({
    key: Buffer.from(process.env.TEST_JWT_PRIVATE_KEY, 'base64'),
    format: 'der',
    type: 'pkcs8',
  });
}

/** Makes the key pair of the run now, so a gateway built next can check its tokens. */
export const prepareTokenKeys = (): void => void signingKey();

export interface TokenOptions {
  /** Any string: an unknown role must be refused too. */
  role?: string;
  sub?: string;
  issuer?: string;
  audience?: string;
  /** Seconds from now; negative for an expired token. */
  expiresIn?: number;
  /** Signed with a key the gateway does not know. */
  foreignKey?: boolean;
}

export async function token(options: TokenOptions = {}): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const key = options.foreignKey ? generateKeyPairSync('ed25519').privateKey : signingKey();
  return new SignJWT({ role: options.role ?? 'customer' })
    .setProtectedHeader({ alg: ACCESS_TOKEN_ALGORITHM, typ: 'JWT' })
    .setIssuer(options.issuer ?? ACCESS_TOKEN_ISSUER)
    .setAudience(options.audience ?? ACCESS_TOKEN_AUDIENCE)
    .setSubject(options.sub ?? USER_ID)
    .setIssuedAt(now - 60)
    .setExpirationTime(now + (options.expiresIn ?? 900))
    .sign(key);
}

export const bearer = async (options?: TokenOptions) => `Bearer ${await token(options)}`;
