import assert from 'node:assert/strict';
import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { describe, it } from 'node:test';
import { parseEnv } from 'node:util';
import { ensureSessionKeys, newKeyPair, PRIVATE_KEY, PUBLIC_KEY } from './session-keys.mjs';

const env = (text) => parseEnv(text);
const der = (value, type) => ({ key: Buffer.from(value, 'base64'), format: 'der', type });

describe('newKeyPair', () => {
  it('makes an Ed25519 pair: what the private key signs, the public key verifies', () => {
    const pair = newKeyPair();
    const privateKey = createPrivateKey(der(pair[PRIVATE_KEY], 'pkcs8'));
    const publicKey = createPublicKey(der(pair[PUBLIC_KEY], 'spki'));
    assert.equal(privateKey.asymmetricKeyType, 'ed25519');
    const signature = sign(null, Buffer.from('token'), privateKey);
    assert.ok(verify(null, Buffer.from('token'), publicKey, signature));
  });

  it('makes a new pair every time', () => {
    assert.notEqual(newKeyPair()[PRIVATE_KEY], newKeyPair()[PRIVATE_KEY]);
  });
});

describe('ensureSessionKeys', () => {
  const start = 'WEB_PORT=3000\nGATEWAY_PORT=3001\n';

  it('appends a pair when there is none, keeping every other line', () => {
    const { text, action } = ensureSessionKeys(start);
    assert.equal(action, 'created');
    assert.ok(text.startsWith(start));
    const values = env(text);
    assert.equal(values.WEB_PORT, '3000');
    assert.ok(values[PRIVATE_KEY] && values[PUBLIC_KEY]);
  });

  it('keeps a matching pair untouched', () => {
    const { text } = ensureSessionKeys(start);
    const again = ensureSessionKeys(text);
    assert.deepEqual(again, { text, action: 'kept' });
  });

  it('replaces both when one is missing', () => {
    const pair = newKeyPair();
    const { text, action } = ensureSessionKeys(`${start}${PRIVATE_KEY}=${pair[PRIVATE_KEY]}\n`);
    assert.equal(action, 'replaced');
    const values = env(text);
    assert.notEqual(values[PRIVATE_KEY], pair[PRIVATE_KEY]);
    assert.equal(ensureSessionKeys(text).action, 'kept');
  });

  it('replaces keys that are not a pair, or not keys at all, leaving one line each', () => {
    const a = newKeyPair();
    const b = newKeyPair();
    for (const broken of [
      `${PRIVATE_KEY}=${a[PRIVATE_KEY]}\n${PUBLIC_KEY}=${b[PUBLIC_KEY]}\n`,
      `${PRIVATE_KEY}=not-a-key\n${PUBLIC_KEY}=${a[PUBLIC_KEY]}\n`,
    ]) {
      const { text, action } = ensureSessionKeys(`${start}${broken}`);
      assert.equal(action, 'replaced');
      assert.equal(text.match(new RegExp(`^${PRIVATE_KEY}=`, 'gm'))?.length, 1);
      assert.equal(text.match(new RegExp(`^${PUBLIC_KEY}=`, 'gm'))?.length, 1);
      assert.equal(ensureSessionKeys(text).action, 'kept');
    }
  });

  it('reads Windows line endings', () => {
    const { text } = ensureSessionKeys(start);
    const crlf = text.replace(/\n/g, '\r\n');
    assert.equal(ensureSessionKeys(crlf).action, 'kept');
  });
});
