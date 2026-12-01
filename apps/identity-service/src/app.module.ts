import { Module } from '@nestjs/common';
import { ServiceCoreModule } from '@master-commerce/service-core';
import { AccountModule } from './account/account.module.js';
import { AddressesModule } from './addresses/addresses.module.js';
import { AuthModule } from './auth/auth.module.js';
import { DatabaseModule } from './db/database.module.js';
import { DatabaseReadiness } from './db/database.readiness.js';
import { IdentityEnv, ROOT_ENV_FILE } from './env.js';

@Module({
  imports: [
    ServiceCoreModule.forRoot({
      service: 'identity-service',
      version: '0.1.0',
      description: 'Internal API of accounts and sessions (ADR 0014)',
      env: IdentityEnv,
      portVariable: 'IDENTITY_PORT',
      envFile: ROOT_ENV_FILE,
      readiness: [DatabaseReadiness],
    }),
    DatabaseModule,
    AuthModule,
    AccountModule,
    AddressesModule,
  ],
})
export class AppModule {}
