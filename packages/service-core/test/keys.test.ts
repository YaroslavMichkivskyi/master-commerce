import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { InvalidConfigError, readEd25519PrivateKey, readEd25519PublicKey } from '../src/index.js';

// ADR 0026: the token keys as they come from .env.
const ed = generateKeyPairSync('ed25519');
const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
const privateValue = (k = ed.privateKey) =>
  k.export({ format: 'der', type: 'pkcs8' }).toString('base64');
const publicValue = (k = ed.publicKey) =>
  k.export({ format: 'der', type: 'spki' }).toString('base64');

describe('Ed25519 keys from .env', () => {
  it('reads a private and a public key of one pair', () => {
    const privateKey = readEd25519PrivateKey(privateValue(), 'PRIV');
    const publicKey = readEd25519PublicKey(publicValue(), 'PUB');
    expect(privateKey.asymmetricKeyType).toBe('ed25519');
    expect(publicKey.type).toBe('public');
  });

  it.each([
    ['not a key', Buffer.from('nonsense').toString('base64')],
    ['an RSA key', privateValue(rsa.privateKey)],
    ['a public key', publicValue()],
  ])('stops on %s where a private key belongs, naming only the variable', (_what, value) => {
    const read = () => readEd25519PrivateKey(value, 'SOME_PRIVATE_KEY');
    expect(read).toThrow(InvalidConfigError);
    expect(read).toThrow(/SOME_PRIVATE_KEY: not an Ed25519 private key/);
    expect(read).not.toThrow(value);
  });

  it.each([
    ['not a key', Buffer.from('nonsense').toString('base64')],
    ['an RSA key', publicValue(rsa.publicKey)],
    ['a private key', privateValue()],
  ])('stops on %s where a public key belongs', (_what, value) => {
    expect(() => readEd25519PublicKey(value, 'SOME_PUBLIC_KEY')).toThrow(
      /SOME_PUBLIC_KEY: not an Ed25519 public key/,
    );
  });
});
