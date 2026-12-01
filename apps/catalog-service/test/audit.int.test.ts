import 'reflect-metadata';
import { type Server } from 'node:http';
import { type INestApplication } from '@nestjs/common';
import type { BrandDto, CategoryDetailDto, ProductDto } from '@master-commerce/dto';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/bootstrap.js';
import { type CatalogDatabase, startCatalogDatabase } from './support/catalog-database.js';

// TASK-7 spec FR-023, FR-021 (ADR 0022 §4 as amended by ADR 0026): the admin API takes
// only an admin, and records who created, changed and deleted what.
describe('who changed the catalog', () => {
  let database: CatalogDatabase;
  let app: INestApplication;
  let owner: pg.Client;

  const ANNA = '0193a7c2-5b1e-7c3d-9a57-00000000a000';
  const BOB = '0193a7c2-5b1e-7c3d-9a57-00000000b000';
  const as = (id: string, role = 'admin') =>
    request
      .agent(app.getHttpServer() as Server)
      .set('X-User-Id', id)
      .set('X-User-Role', role);
  const authors = async (table: string, id: string) =>
    (
      await owner.query<{ created_by: string; updated_by: string; deleted_by: string | null }>(
        `SELECT created_by, updated_by, deleted_by FROM ${table} WHERE id = $1`,
        [id],
      )
    ).rows[0];

  beforeAll(async () => {
    database = await startCatalogDatabase();
    process.env.CATALOG_DATABASE_URL = database.appUrl;
    app = await createApp();
    await app.init();
    owner = new pg.Client({ connectionString: database.ownerUrl });
    await owner.connect();
  });

  afterAll(async () => {
    await owner?.end();
    await app?.close();
    await database?.container.stop();
  });

  it('answers 401 without the user the gateway passes on, 403 to a customer (TC-20)', async () => {
    const anonymous = request(app.getHttpServer() as Server);
    await anonymous.get('/admin/brands').expect(401);
    await as(ANNA, 'customer').get('/admin/brands').expect(403);
    await as(ANNA, 'customer').post('/admin/brands').send({ name: 'X', slug: 'x' }).expect(403);
    // The storefront stays open to anyone.
    await anonymous.get('/storefront/categories').expect(200);
  });

  it('records the creator, then whoever changed, deleted and restored a brand (TC-21)', async () => {
    const created = (
      await as(ANNA).post('/admin/brands').send({ name: 'Audit', slug: 'audit' }).expect(201)
    ).body as BrandDto;
    expect(created).toMatchObject({ createdBy: ANNA, updatedBy: ANNA });
    expect(await authors('brand', created.id)).toEqual({
      created_by: ANNA,
      updated_by: ANNA,
      deleted_by: null,
    });

    const renamed = (
      await as(BOB)
        .patch(`/admin/brands/${created.id}`)
        .set('If-Match', `"${String(created.version)}"`)
        .send({ name: 'Audited' })
        .expect(200)
    ).body as BrandDto;
    expect(renamed).toMatchObject({ createdBy: ANNA, updatedBy: BOB });

    await as(ANNA)
      .delete(`/admin/brands/${created.id}`)
      .set('If-Match', `"${String(renamed.version)}"`)
      .expect(204);
    expect(await authors('brand', created.id)).toEqual({
      created_by: ANNA,
      updated_by: ANNA,
      deleted_by: ANNA,
    });

    await as(BOB)
      .post(`/admin/brands/${created.id}/restore`)
      .set('If-Match', `"${String(renamed.version + 1)}"`)
      .expect(200);
    expect(await authors('brand', created.id)).toEqual({
      created_by: ANNA,
      updated_by: BOB,
      deleted_by: null,
    });
  });

  it('records the authors of a category, its attributes and a product', async () => {
    const parent = (
      await as(ANNA)
        .post('/admin/categories')
        .send({ name: 'Audit root', slug: 'audit-root' })
        .expect(201)
    ).body as CategoryDetailDto;
    expect(await authors('category', parent.id)).toMatchObject({ created_by: ANNA });

    const leaf = (
      await as(ANNA)
        .post('/admin/categories')
        .send({ name: 'Audit leaf', slug: 'audit-leaf', parentId: parent.id })
        .expect(201)
    ).body as CategoryDetailDto;
    const withAttributes = (
      await as(BOB)
        .put(`/admin/categories/${leaf.id}/attributes`)
        .set('If-Match', `"${String(leaf.version)}"`)
        .send({
          attributes: [{ code: 'rt', name: 'RT', type: 'boolean', required: false, sortOrder: 0 }],
        })
        .expect(200)
    ).body as CategoryDetailDto;
    const { rows } = await owner.query<{ created_by: string }>(
      `SELECT created_by FROM category_attribute WHERE category_id = $1`,
      [leaf.id],
    );
    expect(rows.map((r) => r.created_by)).toEqual([BOB]);
    expect(await authors('category', leaf.id)).toMatchObject({ created_by: ANNA, updated_by: BOB });

    // The attribute removed by the next replacement: deleted by its remover.
    await as(ANNA)
      .put(`/admin/categories/${leaf.id}/attributes`)
      .set('If-Match', `"${String(withAttributes.version)}"`)
      .send({ attributes: [] })
      .expect(200);
    const removed = await owner.query<{ deleted_by: string }>(
      `SELECT deleted_by FROM category_attribute WHERE category_id = $1`,
      [leaf.id],
    );
    expect(removed.rows.map((r) => r.deleted_by)).toEqual([ANNA]);

    const brand = (
      await as(ANNA).post('/admin/brands').send({ name: 'Audit p', slug: 'audit-p' }).expect(201)
    ).body as BrandDto;
    const product = (
      await as(BOB)
        .post('/admin/products')
        .send({
          name: 'Audit product',
          slug: 'audit-product',
          sku: 'AUDIT-1',
          brandId: brand.id,
          categoryId: leaf.id,
          priceCents: 100,
          specs: {},
        })
        .expect(201)
    ).body as ProductDto;
    expect(product).toMatchObject({ createdBy: BOB, updatedBy: BOB });
    await as(ANNA)
      .post(`/admin/products/${product.id}/publish`)
      .set('If-Match', `"${String(product.version)}"`)
      .expect(200);
    expect(await authors('product', product.id)).toMatchObject({
      created_by: BOB,
      updated_by: ANNA,
    });
  });
});
