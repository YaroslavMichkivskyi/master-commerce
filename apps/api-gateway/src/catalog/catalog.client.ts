import { Injectable } from '@nestjs/common';
import { CategoryListDto } from '@master-commerce/dto';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { GatewayEnv } from '../env.js';
import { UpstreamClient } from '../upstream/upstream.client.js';
import { UpstreamBadResponseError } from '../upstream/upstream.errors.js';

/**
 * Client of catalog-service. The public list is checked against the shared DTO; the
 * storefront and admin APIs are forwarded as the catalog answers them (`forward`).
 */
@Injectable()
export class CatalogClient extends UpstreamClient {
  constructor(env: GatewayEnv) {
    super('catalog-service', env.CATALOG_SERVICE_URL, env.UPSTREAM_TIMEOUT_MS);
  }

  async listCategories(): Promise<CategoryListDto> {
    const body = await this.get('/categories');
    // class-validator throws (not reports) on a non-object such as `null`.
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      throw new UpstreamBadResponseError(this.upstream, 'body is not a JSON object');
    }
    const dto = plainToInstance(CategoryListDto, body);
    // `whitelist` strips fields the DTO does not declare: whatever the catalog adds later
    // never reaches the public API unless the shared contract is changed first.
    const errors = await validate(dto, { forbidUnknownValues: true, whitelist: true });
    if (errors.length > 0) {
      throw new UpstreamBadResponseError(this.upstream, 'body does not match CategoryListDto');
    }
    return dto;
  }
}
