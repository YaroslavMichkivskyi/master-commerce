import { Module, type OnModuleInit } from '@nestjs/common';
import { APP_GUARD, HttpAdapterHost } from '@nestjs/core';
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
export class AppModule implements OnModuleInit {
  constructor(
    private readonly adapter: HttpAdapterHost,
    private readonly env: GatewayEnv,
  ) {}

  /** `req.ip` is the client's address behind the trusted hops (research R-5). */
  onModuleInit(): void {
    const proxies = this.env.GATEWAY_TRUSTED_PROXIES.split(',').map((s) => s.trim());
    const express = this.adapter.httpAdapter.getInstance<{
      set(name: string, value: unknown): void;
    }>();
    express.set('trust proxy', proxies);
  }
}
