// The local key pair that signs and checks access tokens (ADR 0026). identity-service
// signs with the private key, api-gateway checks with the public key. No key is
// committed: `docker compose up` (preflight.mjs in `setup`) writes a pair made on this
// machine into `.env`.
// Both values are base64 DER on one line (PKCS#8 / SPKI), so `.env` needs no multi-line
// values.
import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto';
import { parseEnv } from 'node:util';

export const PRIVATE_KEY = 'IDENTITY_JWT_PRIVATE_KEY';
export const PUBLIC_KEY = 'GATEWAY_JWT_PUBLIC_KEY';

/** A new Ed25519 pair as the two `.env` values. */
export function newKeyPair() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return {
    [PRIVATE_KEY]: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
    [PUBLIC_KEY]: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
  };
}

/** The public key that belongs to a private key value, or `null` if it is not one. */
function publicKeyOf(privateValue) {
  try {
    const key = createPrivateKey({
      key: Buffer.from(privateValue, 'base64'),
      format: 'der',
      type: 'pkcs8',
    });
    if (key.asymmetricKeyType !== 'ed25519') return null;
    return createPublicKey(key).export({ format: 'der', type: 'spki' }).toString('base64');
  } catch {
    return null;
  }
}

/** Drops every line that sets one of `names`. */
function withoutSettings(text, names) {
  return text
    .split(/\r?\n/)
    .filter((line) => !names.some((name) => new RegExp(`^\\s*${name}\\s*=`).test(line)))
    .join('\n');
}

/**
 * Makes sure `.env` text holds a matching pair. Answers `{ text, action }`:
 * `kept` — both there and they match; `created` — none there, a new pair appended;
 * `replaced` — one missing, or not a pair: both replaced by a new pair (tokens issued
 * with the old key stop working, so everyone signs in again — fine locally).
 */
export function ensureSessionKeys(text, makePair = newKeyPair) {
  const current = parseEnv(text);
  const privateValue = current[PRIVATE_KEY];
  const publicValue = current[PUBLIC_KEY];
  if (privateValue && publicValue && publicKeyOf(privateValue) === publicValue) {
    return { text, action: 'kept' };
  }
  const action = privateValue || publicValue ? 'replaced' : 'created';
  const pair = makePair();
  const base = withoutSettings(text, [PRIVATE_KEY, PUBLIC_KEY]).replace(/\n*$/, '\n');
  const block =
    '\n# Local key pair for access tokens (ADR 0026), made by docker compose up; never commit it\n' +
    `${PRIVATE_KEY}=${pair[PRIVATE_KEY]}\n${PUBLIC_KEY}=${pair[PUBLIC_KEY]}\n`;
  return { text: base + block, action };
}
