import 'reflect-metadata';
import { type Server } from 'node:http';
import {
  Controller,
  Get,
  type HttpException,
  type INestApplication,
  Module,
  PreconditionFailedException,
  UseInterceptors,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EtagInterceptor, etag, expectedVersion } from '../src/index.js';

// ADR 0022 §5: entity versions over HTTP. Moved from catalog-service (TASK-4 FR-033).
describe('If-Match', () => {
  it.each([
    ['"3"', 3],
    [' "12" ', 12],
    ['W/"7"', 7],
  ])('reads %j as version %i', (header, version) => {
    expect(expectedVersion(header)).toBe(version);
  });

  it.each([undefined, '', '  '])('answers 428 for %j', (header) => {
    try {
      expectedVersion(header);
      expect.unreachable();
    } catch (error) {
      expect((error as HttpException).getStatus()).toBe(428);
    }
  });

  it.each(['*', '3', '"0"', '"-1"', '"3", "4"', '"abc"', '"1234567890"'])(
    'answers 412 for %j: it matches no version',
    (header) => {
      expect(() => expectedVersion(header)).toThrow(PreconditionFailedException);
    },
  );

  it('writes the ETag a later If-Match is read from', () => {
    expect(expectedVersion(etag(42))).toBe(42);
  });
});

@Controller()
@UseInterceptors(EtagInterceptor)
class ThingsController {
  @Get('thing')
  thing() {
    return { id: 'a', version: 7 };
  }

  @Get('page')
  page() {
    return { items: [{ id: 'a', version: 7 }], nextCursor: null };
  }
}

@Module({ controllers: [ThingsController] })
class ThingsModule {}

describe('EtagInterceptor', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer() as Server);

  beforeAll(async () => {
    const express = await NestFactory.create<NestExpressApplication>(ThingsModule, {
      logger: false,
    });
    // As createServiceApp does: Express's own body-hash ETag would hide ours being absent.
    express.set('etag', false);
    app = express;
    await app.init();
  });

  afterAll(() => app?.close());

  it('sends the version of a single entity as its ETag', async () => {
    const res = await http().get('/thing').expect(200);
    expect(res.headers.etag).toBe('"7"');
  });

  it('sends none for a page, which has no version of its own', async () => {
    const res = await http().get('/page').expect(200);
    expect(res.headers.etag).toBeUndefined();
  });
});
