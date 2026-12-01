import 'reflect-metadata';
import { performance } from 'node:perf_hooks';
import { type INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AccessTokenVerifier } from '../src/auth/access-token.verifier.js';
import { createApp } from '../src/bootstrap.js';
import { token } from '../test/support/tokens.js';

// What checking an access token adds to a gateway request (TASK-7 NFR-001: under 5 ms),
// on demand: `pnpm --filter api-gateway test:nfr`. The verifier the running gateway uses
// (from its own DI container) checks one valid token many times after a warm-up: the
// signature with the public key, the issuer, the audience, the expiry, the claims.

const RUNS = Number(process.env.NFR_RUNS ?? 2_000);
const WARM_UP = 50;
const VERIFY_P95_MS = 5;

const p95 = (times: number[]) => {
  const sorted = [...times].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)]!;
};
const round = (ms: number) => Math.round(ms * 1000) / 1000;

describe('the token check of the gateway', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.LOG_LEVEL = 'warn';
    app = await createApp();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it(`adds under ${VERIFY_P95_MS} ms at P95`, async () => {
    const verifier = app.get(AccessTokenVerifier);
    const valid = await token({ role: 'admin' });
    for (let i = 0; i < WARM_UP; i++) await verifier.verify(valid);

    const times: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      const start = performance.now();
      await verifier.verify(valid);
      times.push(performance.now() - start);
    }
    const sorted = [...times].sort((a, b) => a - b);
    console.table([
      {
        checks: RUNS,
        p50: round(sorted[Math.floor(RUNS / 2)]!),
        p95: round(p95(times)),
        max: round(sorted.at(-1)!),
      },
    ]);
    expect(p95(times)).toBeLessThan(VERIFY_P95_MS);
  });
});
