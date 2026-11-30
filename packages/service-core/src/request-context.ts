import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AuthenticatedUser } from './auth.js';

/** Header that carries the correlation id between callers and services (FR-011). */
export const REQUEST_ID_HEADER = 'x-request-id';

// A caller's id is kept only if it is short and plain, so it is safe in logs and headers.
const WELL_FORMED = /^[A-Za-z0-9._:-]{1,128}$/;

/** What one request carries along its call chain. */
interface RequestStore {
  requestId: string;
  /** The verified user, once a guard has checked who is calling (ADR 0026). */
  user?: AuthenticatedUser;
}

const storage = new AsyncLocalStorage<RequestStore>();

/** The incoming id if well-formed, a new UUID otherwise. */
export function requestIdFrom(header: unknown): string {
  return typeof header === 'string' && WELL_FORMED.test(header) ? header : randomUUID();
}

/**
 * First middleware of every request: fixes its id, returns it in the response header and
 * keeps it for the whole call chain, where the logger and `correlationHeaders()` read it.
 * Plain Node types: it works as Express middleware and on a bare HTTP server alike.
 */
export function requestContext(req: IncomingMessage, res: ServerResponse, next: () => void): void {
  const id = requestIdFrom(req.headers[REQUEST_ID_HEADER]);
  res.setHeader(REQUEST_ID_HEADER, id);
  storage.run({ requestId: id }, next);
}

/** The id of the request being handled, if any. */
export function currentRequestId(): string | undefined {
  return storage.getStore()?.requestId;
}

/**
 * Records the verified user of the request being handled (the gateway's token guard, a
 * service's UserHeadersGuard), so calls it makes to other services act for that user.
 */
export function setRequestUser(user: AuthenticatedUser): void {
  const store = storage.getStore();
  if (store) store.user = user;
}

/** The verified user of the request being handled, if a guard has set one. */
export function currentUser(): AuthenticatedUser | undefined {
  return storage.getStore()?.user;
}

/**
 * Headers to add to a call to another service: the request id, so it logs the same id
 * (FR-012), and the verified user, if any (ADR 0026). Nothing a client sent is passed on:
 * the user comes only from a guard.
 */
export function correlationHeaders(): Record<string, string> {
  const store = storage.getStore();
  if (!store) return {};
  return {
    [REQUEST_ID_HEADER]: store.requestId,
    ...(store.user ? { 'x-user-id': store.user.id, 'x-user-role': store.user.role } : {}),
  };
}
