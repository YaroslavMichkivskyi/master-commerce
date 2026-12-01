import { createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto';
import { InvalidConfigError } from './env.js';

// Ed25519 keys from their `.env` values (ADR 0026): base64 DER on one line — PKCS#8 for a
// private key, SPKI for a public one — as `docker compose up` writes them
// (tools/scripts/session-keys.mjs). A value that is not such a key stops the service at
// start, naming the variable, never showing the value.

function invalid(variable: string, what: string): InvalidConfigError {
  return new InvalidConfigError(
    'Invalid configuration, the service cannot start:\n' +
      `  ${variable}: not an Ed25519 ${what} (base64 ${what === 'private key' ? 'PKCS#8' : 'SPKI'} DER); ` +
      '`docker compose up` makes a local one in .env',
  );
}

function read(value: string, variable: string, kind: 'private' | 'public'): KeyObject {
  let key: KeyObject | undefined;
  try {
    const der = { key: Buffer.from(value, 'base64'), format: 'der' } as const;
    key =
      kind === 'private'
        ? createPrivateKey({ ...der, type: 'pkcs8' })
        : createPublicKey({ ...der, type: 'spki' });
  } catch {
    // not a key: reported below
  }
  if (!key || key.asymmetricKeyType !== 'ed25519') throw invalid(variable, `${kind} key`);
  return key;
}

/** The private key in `value`; `variable` names it in the error. */
export const readEd25519PrivateKey = (value: string, variable: string): KeyObject =>
  read(value, variable, 'private');

/** The public key in `value`; `variable` names it in the error. */
export const readEd25519PublicKey = (value: string, variable: string): KeyObject =>
  read(value, variable, 'public');
