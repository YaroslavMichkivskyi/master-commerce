import { applyDecorators, UseInterceptors } from '@nestjs/common';
import { ApiProblemResponses, EtagInterceptor, RequireRole } from '@master-commerce/service-core';

/**
 * An admin controller: the `admin` role only — the user the gateway verified and passed on
 * (TASK-7, ADR 0026), who is also recorded as the author of each change — with the
 * `ETag` interceptor and the shared answers.
 */
export const AdminApi = () =>
  applyDecorators(RequireRole('admin'), UseInterceptors(EtagInterceptor), ApiProblemResponses(400));
