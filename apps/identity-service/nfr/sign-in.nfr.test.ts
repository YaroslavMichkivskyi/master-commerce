import 'reflect-metadata';
import { type Server } from 'node:http';
import { performance } from 'node:perf_hooks';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { type IdentityDatabase, startIdentityDatabase } from '../test/support/identity-database.js';

// Speed of sign-in (TASK-7 NFR-001: P95 under 500 ms on the local stack), on demand:
// `pnpm --filter identity-service test:nfr`. A fresh PostgreSQL 17, the service in-process,
// each sign-in timed through HTTP after a warm-up: one at a time, then ten at once (argon2
// runs on libuv's threads, so parallel sign-ins queue for them).

const RUNS = Number(process.env.NFR_RUNS ?? 100);
const PARALLEL = 10;
const WARM_UP = 5;
const SIGN_IN_P95_MS = 500;
const PASSWORD = 'a phrase of four words';

const p95 = (times: number[]) => {
  const sorted = [...times].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)]!;
};
const round = (ms: number) => Math.round(ms * 10) / 10;

describe('sign-in speed', () => {
  let db: IdentityDatabase;
  let app: INestApplication;
  const report: { group: string; requests: number; p50: number; p95: number; max: number }[] = [];

  const http = () => request(app.getHttpServer() as Server);
  const users = Array.from({ length: PARALLEL }, (_, i) => `nfr-${i}@example.test`);

  /** One sign-in, timed; it must succeed. */
  async function signIn(email: string): Promise<number> {
    const start = performance.now();
    await http().post('/auth/sign-in').send({ email, password: PASSWORD }).expect(200);
    return performance.now() - start;
  }

  function record(group: string, times: number[]) {
    const sorted = [...times].sort((a, b) => a - b);
    report.push({
      group,
      requests: times.length,
      p50: round(sorted[Math.floor(sorted.length / 2)]!),
      p95: round(p95(times)),
      max: round(sorted.at(-1)!),
    });
  }

  beforeAll(async () => {
    db = await startIdentityDatabase();
    process.env.IDENTITY_DATABASE_URL = db.appUrl;
    process.env.LOG_LEVEL = 'warn';
    app = await createApp();
    await app.init();
    for (const email of users) {
      await http()
        .post('/auth/sign-up')
        .send({ email, password: PASSWORD, name: 'NFR' })
        .expect(201);
    }
    for (let i = 0; i < WARM_UP; i++) await signIn(users[0]!);
  });

  afterAll(async () => {
    console.table(report);
    await app?.close();
    await db?.container.stop();
  });

  it(`one at a time: P95 under ${SIGN_IN_P95_MS} ms`, async () => {
    const times: number[] = [];
    for (let i = 0; i < RUNS; i++) times.push(await signIn(users[i % users.length]!));
    record('one at a time', times);
    expect(p95(times)).toBeLessThan(SIGN_IN_P95_MS);
  });

  it(`${PARALLEL} at once: P95 under ${SIGN_IN_P95_MS} ms`, async () => {
    const times: number[] = [];
    for (let batch = 0; batch < RUNS / PARALLEL; batch++) {
      times.push(...(await Promise.all(users.map((email) => signIn(email)))));
    }
    record(`${PARALLEL} at once`, times);
    expect(p95(times)).toBeLessThan(SIGN_IN_P95_MS);
  });
});
