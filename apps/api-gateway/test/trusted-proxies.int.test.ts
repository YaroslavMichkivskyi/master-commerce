import 'reflect-metadata';
import { createServer, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';

// research R-5: the sign-in limit counts the address behind trusted hops only. A client
// that is not a trusted hop cannot pose as many addresses with X-Forwarded-For.
describe('X-Forwarded-For from a hop that is not trusted', () => {
  let upstream: Server;
  let app: INestApplication;
  let reached = 0;

  beforeAll(async () => {
    upstream = createServer((_req, res) => {
      reached += 1;
      res
        .writeHead(401, { 'content-type': 'application/problem+json' })
        .end(JSON.stringify({ status: 401, detail: 'E-mail or password is wrong' }));
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    process.env.IDENTITY_SERVICE_URL = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
    // The test calls from 127.0.0.1, which is not in this list.
    process.env.GATEWAY_TRUSTED_PROXIES = '10.0.0.0/8';
    app = await createApp();
    await app.init();
  });

  afterAll(async () => {
    delete process.env.GATEWAY_TRUSTED_PROXIES;
    await app?.close();
    upstream?.closeAllConnections();
    await new Promise((resolve) => upstream?.close(resolve));
  });

  it('is ignored: a new header per attempt does not lift the limit', async () => {
    const http = () => request(app.getHttpServer() as Server);
    for (let i = 0; i < 5; i++) {
      await http()
        .post('/api/v1/auth/sign-in')
        .set('X-Forwarded-For', `203.0.113.${String(i)}`)
        .send({ email: 'target@example.test', password: 'guess' })
        .expect(401);
    }
    await http()
      .post('/api/v1/auth/sign-in')
      .set('X-Forwarded-For', '198.51.100.99')
      .send({ email: 'target@example.test', password: 'guess' })
      .expect(429);
    expect(reached).toBe(5);
  });
});
