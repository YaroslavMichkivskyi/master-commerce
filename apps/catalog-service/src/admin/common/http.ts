import { applyDecorators, UseInterceptors } from '@nestjs/common';
import { ApiProblemResponses, EtagInterceptor } from '@master-commerce/service-core';

/** The interceptor and the shared answers of an admin controller. */
export const AdminApi = () =>
  applyDecorators(UseInterceptors(EtagInterceptor), ApiProblemResponses(400));
