import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  assertRole,
  type AuthenticatedUser,
  authRequirement,
  setRequestUser,
} from '@master-commerce/service-core';
import type { Request, Response } from 'express';
import { AccessTokenVerifier, InvalidTokenError } from './access-token.verifier.js';

const BEARER = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/;

/**
 * The gateway's door (spec FR-021, research R-4): a guarded endpoint needs a valid access
 * token — none or a bad one `401` with `WWW-Authenticate: Bearer`, a wrong role `403`.
 * The verified user goes on the request (`@CurrentUser()`) and into the request context,
 * from which every call to a service sends it as X-User-Id / X-User-Role. What a client
 * sends in those headers itself is never passed on: the services get only this.
 */
@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: AccessTokenVerifier,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requirement = authRequirement(this.reflector, context);
    // A public endpoint needs no token, and a bad one there is ignored.
    if (requirement === undefined || requirement === 'public') return true;
    const http = context.switchToHttp();
    const req = http.getRequest<Request & { user?: AuthenticatedUser }>();
    const res = http.getResponse<Response>();
    const match = BEARER.exec(req.headers.authorization ?? '');
    if (!match) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      throw new UnauthorizedException('Sign in first');
    }
    let user: AuthenticatedUser;
    try {
      user = await this.tokens.verify(match[1]!);
    } catch (error) {
      if (!(error instanceof InvalidTokenError)) throw error;
      // RFC 6750 §3: the client may refresh and retry.
      res.setHeader('WWW-Authenticate', 'Bearer error="invalid_token"');
      throw new UnauthorizedException(error.message);
    }
    assertRole(requirement, user);
    req.user = user;
    setRequestUser(user);
    return true;
  }
}
