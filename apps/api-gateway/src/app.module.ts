import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ServiceCoreModule } from '@master-commerce/service-core';
import { AccessTokenGuard } from './auth/access-token.guard.js';
import { AccessTokenVerifier } from './auth/access-token.verifier.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { IdentityModule } from './identity/identity.module.js';
import { GatewayEnv, ROOT_ENV_FILE } from './env.js';

@Module({
  imports: [
    ServiceCoreModule.forRoot({
      service: 'api-gateway',
      version: '0.1.0',
      description: 'Public API of the shop (ADR 0014)',
      env: GatewayEnv,
      portVariable: 'GATEWAY_PORT',
      envFile: ROOT_ENV_FILE,
      // The gateway checks access tokens itself (ADR 0026); no trust in user headers.
      userAuth: 'bearer',
      // No readiness checks: an upstream outage is answered per request (502 / 503) and
      // must not take the gateway out of rotation.
    }),
    CatalogModule,
    IdentityModule,
  ],
  providers: [AccessTokenVerifier, { provide: APP_GUARD, useClass: AccessTokenGuard }],
})
export class AppModule {}
