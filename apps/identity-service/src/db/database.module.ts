import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import pg from 'pg';
import { IdentityEnv } from '../env.js';
import { connectDatabase, createPool, DB, PG_POOL } from './database.js';

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [IdentityEnv],
      useFactory: (env: IdentityEnv) => createPool(env.IDENTITY_DATABASE_URL),
    },
    { provide: DB, inject: [PG_POOL], useFactory: (pool: pg.Pool) => connectDatabase(pool) },
  ],
  exports: [PG_POOL, DB],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  // After the HTTP server has stopped, so in-flight requests still had the pool.
  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
