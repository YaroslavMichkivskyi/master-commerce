import 'reflect-metadata';
import { type Server } from 'node:http';
import { Controller, Get, type INestApplication, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, NestFactory } from '@nestjs/core';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type AuthenticatedUser,
  correlationHeaders,
  CurrentUser,
  ProblemFilter,
  Public,
  RequireRole,
  requestContext,
  setupOpenApi,
  SignedIn,
  UserHeadersGuard,
} from '../src/index.js';

// TASK-7 (ADR 0026): who may call an endpoint, as a service behind the gateway sees it.

@Controller('me')
@SignedIn()
class MeController {
  @Get()
  me(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }

  // What a call to another service from here would carry.
  @Get('onward')
  onward(): Record<string, string> {
    return correlationHeaders();
  }
}

@Controller('admin')
@RequireRole('admin')
class AdminController {
  @Get()
  list(): string[] {
    return ['secret'];
  }

  // A method marker overrides the controller's.
  @Get('open')
  @Public()
  open(): string {
    return 'open';
  }
}

@Controller('shop')
@Public()
class ShopController {
  @Get()
  list(): string[] {
    return [];
  }

  @Get('onward')
  onward(): Record<string, string> {
    return correlationHeaders();
  }
}

@Module({
  controllers: [MeController, AdminController, ShopController],
  providers: [
    { provide: APP_GUARD, useClass: UserHeadersGuard },
    { provide: APP_FILTER, useClass: ProblemFilter },
  ],
})
class TestModule {}

const ID = '0193a7c2-5b1e-7c3d-9a57-1b2c3d4e5f60';

interface Operation {
  description?: string;
  security?: unknown[];
  responses: Record<string, unknown>;
}

describe('UserHeadersGuard and the auth markers', () => {
  let app: INestApplication;
  let doc: {
    paths: Record<string, Record<string, Operation>>;
    components: { securitySchemes: Record<string, unknown> };
  };
  const http = () => request(app.getHttpServer() as Server);
  const as = (path: string, id?: string, role?: string) => {
    const req = http().get(path);
    if (id !== undefined) req.set('X-User-Id', id);
    if (role !== undefined) req.set('X-User-Role', role);
    return req;
  };

  beforeAll(async () => {
    app = await NestFactory.create(TestModule, { logger: false });
    app.use(requestContext);
    setupOpenApi(app, { service: 's', version: '1', description: 'd' });
    await app.init();
    doc = (await http().get('/docs-json').expect(200)).body as typeof doc;
  });

  afterAll(() => app?.close());

  it('gives a signed-in endpoint the user the gateway passed on', async () => {
    const res = await as('/me', ID.toUpperCase(), 'customer').expect(200);
    expect(res.body).toEqual({ id: ID, role: 'customer' });
  });

  it.each([
    ['no headers', undefined, undefined],
    ['no role', ID, undefined],
    ['an id that is not a UUID', 'admin', 'customer'],
    ['an unknown role', ID, 'root'],
  ])('answers 401 to a guarded endpoint with %s', async (_what, id, role) => {
    const res = await as('/me', id, role).expect(401);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
    expect(res.body).toMatchObject({ status: 401, detail: 'Sign in first' });
  });

  it('answers 403 to a user without the role, and passes one with it', async () => {
    const res = await as('/admin', ID, 'customer').expect(403);
    expect(res.body).toMatchObject({ detail: 'This needs the admin role' });
    await as('/admin', ID, 'admin').expect(200);
    await as('/admin').expect(401);
  });

  it('passes the verified user on to the calls a guarded endpoint makes', async () => {
    const res = await as('/me/onward', ID, 'admin').set('X-Request-Id', 'req-1').expect(200);
    expect(res.body).toEqual({ 'x-request-id': 'req-1', 'x-user-id': ID, 'x-user-role': 'admin' });
  });

  it('passes no user on from a public endpoint, whatever the client sent', async () => {
    const res = await as('/shop/onward', ID, 'admin').set('X-Request-Id', 'req-2').expect(200);
    expect(res.body).toEqual({ 'x-request-id': 'req-2' });
  });

  it('lets anyone call a public endpoint, whatever headers it sends', async () => {
    await as('/shop').expect(200);
    await as('/shop', 'garbage', 'root').expect(200);
    await as('/admin/open').expect(200);
  });

  it('documents each requirement: security, a line, and the 401 / 403 answers', () => {
    const me = doc.paths['/me']!.get!;
    expect(me.security).toEqual([{ user: [] }]);
    expect(me.description).toBe('**Auth:** a signed-in user.');
    expect(Object.keys(me.responses)).toEqual(expect.arrayContaining(['401', '500']));
    expect(me.responses).not.toHaveProperty('403');

    const admin = doc.paths['/admin']!.get!;
    expect(admin.description).toBe('**Auth:** the `admin` role.');
    expect(Object.keys(admin.responses)).toEqual(expect.arrayContaining(['401', '403']));

    expect(doc.paths['/admin/open']!.get!.security).toEqual([]);
    expect(doc.paths['/shop']!.get!.responses).not.toHaveProperty('401');
  });

  it('describes the user headers as the scheme of a service behind the gateway', () => {
    expect(doc.components.securitySchemes.user).toMatchObject({
      type: 'apiKey',
      in: 'header',
      name: 'X-User-Id',
    });
  });
});

describe('the bearer scheme of the gateway', () => {
  it('is a JWT bearer token', async () => {
    const app = await NestFactory.create(TestModule, { logger: false });
    try {
      const document = setupOpenApi(app, {
        service: 's',
        version: '1',
        description: 'd',
        userAuth: 'bearer',
      });
      expect(document.components?.securitySchemes?.user).toMatchObject({
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      });
    } finally {
      await app.close();
    }
  });
});
