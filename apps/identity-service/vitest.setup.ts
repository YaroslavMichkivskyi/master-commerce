import { generateKeyPairSync } from 'node:crypto';

// Tests sign with a key made for the run (ADR 0026: no key is committed). A key already
// in the environment, or in the local .env read by the service, is used as it is.
if (!process.env.IDENTITY_JWT_PRIVATE_KEY) {
  const { privateKey } = generateKeyPairSync('ed25519');
  process.env.IDENTITY_JWT_PRIVATE_KEY = privateKey
    .export({ format: 'der', type: 'pkcs8' })
    .toString('base64');
}
