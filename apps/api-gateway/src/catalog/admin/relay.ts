import { applyDecorators } from '@nestjs/common';
import { ApiProblemResponses, RequireRole } from '@master-commerce/service-core';

/** Where the catalog's admin API is served by the gateway (research R-11). */
export const ADMIN_PREFIX = 'api/v1/admin/catalog';

/**
 * Every admin endpoint of the gateway: the `admin` role only (TASK-7 spec FR-021, US-5),
 * with the answers forwarding adds to the catalog's own.
 */
export const AdminForward = () =>
  applyDecorators(
    RequireRole('admin'),
    ApiProblemResponses(
      400,
      [502, 'catalog-service answered with an error'],
      [503, 'catalog-service is unreachable or timed out'],
    ),
  );
