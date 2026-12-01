import { Injectable } from '@nestjs/common';
import { GatewayEnv } from '../env.js';
import { UpstreamClient } from '../upstream/upstream.client.js';

/** Client of identity-service: its API is forwarded as identity answers it (ADR 0021). */
@Injectable()
export class IdentityClient extends UpstreamClient {
  constructor(env: GatewayEnv) {
    super('identity-service', env.IDENTITY_SERVICE_URL, env.UPSTREAM_TIMEOUT_MS);
  }
}
