import {
  type CallHandler,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  type NestInterceptor,
  PreconditionFailedException,
} from '@nestjs/common';
import { type Observable, tap } from 'rxjs';

// The HTTP side of entity versions (ADR 0022 §5): `ETag: "<version>"` on answers, the
// version a change is based on from `If-Match`. The SQL side — a versioned UPDATE — is
// each service's own. `ApiVersionedWrite()` (openapi.ts) documents the same answers.

/** The `ETag` of a version: `"3"`. */
export const etag = (version: number): string => `"${version}"`;

/**
 * The version a change is based on, from `If-Match`. Missing → `428`; anything that is
 * not one version (`*`, a list, garbage) matches no version → `412`.
 *
 * A weak `W/"3"` is read as version 3, on purpose: RFC 9110 compares `If-Match` strongly,
 * but a proxy that compresses responses weakens the ETags it passes on, and a client
 * behind it could then never change anything. Our version is exact either way.
 */
export function expectedVersion(ifMatch: string | undefined): number {
  if (ifMatch === undefined || ifMatch.trim() === '') {
    throw new HttpException(
      'This change needs If-Match with the version you read, e.g. If-Match: "3"',
      HttpStatus.PRECONDITION_REQUIRED,
    );
  }
  const match = /^\s*(?:W\/)?"([1-9]\d{0,8})"\s*$/.exec(ifMatch);
  if (!match) {
    throw new PreconditionFailedException(`If-Match ${ifMatch} matches no version`);
  }
  return Number(match[1]);
}

/**
 * Sends `ETag: "<version>"` with every single-entity answer. A page has no `version` of
 * its own, so it gets none.
 */
@Injectable()
export class EtagInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      tap((body) => {
        const version = (body as { version?: unknown } | undefined)?.version;
        if (typeof version === 'number') {
          context
            .switchToHttp()
            .getResponse<{ setHeader(name: string, value: string): void }>()
            .setHeader('ETag', etag(version));
        }
      }),
    );
  }
}
