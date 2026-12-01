import 'reflect-metadata';
import { type Server } from 'node:http';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { type IdentityDatabase, startIdentityDatabase } from './support/identity-database.js';

// The service-core chassis (TASK-3) on identity's own database.
describe('identity-service against PostgreSQL', () => {
  let db: IdentityDatabase;
  let app: INestApplication;
  let stopped = false;

  const http = () => request(app.getHttpServer() as Server);

  beforeAll(async () => {
    db = await startIdentityDatabase();
    process.env.IDENTITY_DATABASE_URL = db.appUrl;
    app = await createApp();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    if (!stopped) await db?.container.stop();
  });

  it('serves its OpenAPI document and Swagger UI', async () => {
    const res = await http().get('/docs-json').expect(200);
    expect((res.body as { info: { title: string } }).info.title).toBe('identity-service');
    await http().get('/docs').expect(200);
  });

  it('exposes Prometheus metrics', async () => {
    const res = await http().get('/metrics').expect(200);
    expect(res.text).toContain('http_request_duration_seconds');
  });

  it('GET /health/ready reports the database up', async () => {
    const res = await http().get('/health/ready').expect(200);
    expect((res.body as { info: Record<string, { status: string }> }).info.database).toEqual({
      status: 'up',
    });
  });

  // Last: it stops the database.
  it('GET /health/ready answers 503 when the database is gone, liveness stays 200', async () => {
    await db.container.stop();
    stopped = true;
    await http().get('/health/live').expect(200);
    const res = await http().get('/health/ready').expect(503);
    expect((res.body as { error: Record<string, unknown> }).error.database).toEqual({
      status: 'down',
      message: 'database unreachable',
    });
  });
});
