import {
  applyDecorators,
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiExtension } from '@nestjs/swagger';
import { type Role, ROLES } from '@master-commerce/dto';
import { setRequestUser } from './request-context.js';

// Who may call an endpoint (TASK-7, ADR 0026). Every endpoint says it — @Public(),
// @SignedIn() or @RequireRole(...) — and the OpenAPI document refuses one that does not.
// The gateway checks the access token and passes the verified user to the services in
// X-User-Id / X-User-Role; a service trusts those headers and nothing else.

export const USER_ID_HEADER = 'x-user-id';
export const USER_ROLE_HEADER = 'x-user-role';

/** The extension the OpenAPI document reads; also the guard's metadata key. */
export const AUTH_EXTENSION = 'x-auth';

export type AuthRequirement = 'public' | 'signed-in' | `role:${Role}`;

/** The user a request acts for, as the gateway verified it. */
export interface AuthenticatedUser {
  id: string;
  role: Role;
}

const mark = (requirement: AuthRequirement) =>
  applyDecorators(
    SetMetadata(AUTH_EXTENSION, requirement),
    ApiExtension(AUTH_EXTENSION, requirement),
  );

/** Open to anyone (FR-051). */
export const Public = (): MethodDecorator & ClassDecorator => mark('public');

/** Any signed-in user; `401` without one. */
export const SignedIn = (): MethodDecorator & ClassDecorator => mark('signed-in');

/** A signed-in user with this role; `401` without a user, `403` with another role. */
export const RequireRole = (role: Role): MethodDecorator & ClassDecorator => mark(`role:${role}`);

/** The requirement of the handler, else of its controller. */
export function authRequirement(
  reflector: Reflector,
  context: ExecutionContext,
): AuthRequirement | undefined {
  return reflector.getAllAndOverride<AuthRequirement | undefined>(AUTH_EXTENSION, [
    context.getHandler(),
    context.getClass(),
  ]);
}

/** `403` when the user's role is not the one required, else nothing. */
export function assertRole(requirement: AuthRequirement, user: AuthenticatedUser): void {
  if (requirement.startsWith('role:') && requirement !== `role:${user.role}`) {
    throw new ForbiddenException(`This needs the ${requirement.slice(5)} role`);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type WithUser = {
  headers: Record<string, string | string[] | undefined>;
  user?: AuthenticatedUser;
};

/**
 * The guard of a service behind the gateway (registered by ServiceCoreModule unless the
 * app checks tokens itself): reads the user the gateway passed on, refuses a guarded
 * endpoint without one, and puts it on the request for @CurrentUser().
 */
@Injectable()
export class UserHeadersGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requirement = authRequirement(this.reflector, context);
    // No requirement: not an HTTP endpoint of ours (the OpenAPI check catches those).
    if (requirement === undefined || requirement === 'public') return true;
    const req = context.switchToHttp().getRequest<WithUser>();
    const id = req.headers[USER_ID_HEADER];
    const role = req.headers[USER_ROLE_HEADER];
    if (
      typeof id !== 'string' ||
      !UUID.test(id) ||
      typeof role !== 'string' ||
      !(ROLES as readonly string[]).includes(role)
    ) {
      throw new UnauthorizedException('Sign in first');
    }
    const user: AuthenticatedUser = { id: id.toLowerCase(), role: role as Role };
    assertRole(requirement, user);
    req.user = user;
    setRequestUser(user);
    return true;
  }
}

/** The verified user of a guarded endpoint. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser => {
    const user = context.switchToHttp().getRequest<WithUser>().user;
    // Only reachable on a public endpoint, where asking for the user is a bug.
    if (!user) throw new Error('@CurrentUser() on an endpoint that is not @SignedIn()');
    return user;
  },
);
