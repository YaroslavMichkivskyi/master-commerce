import { generateKeyPairSync } from 'node:crypto';

// Tests check tokens with a pair made for the run (ADR 0026: no key is committed). The
// private half signs the tokens tests send (test/support/tokens.ts); the gateway gets
// the public half as it would from .env.
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
process.env.GATEWAY_JWT_PUBLIC_KEY = publicKey
  .export({ format: 'der', type: 'spki' })
  .toString('base64');
process.env.TEST_JWT_PRIVATE_KEY = privateKey
  .export({ format: 'der', type: 'pkcs8' })
  .toString('base64');
