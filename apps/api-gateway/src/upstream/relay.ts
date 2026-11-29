import {
  BadRequestException,
  Headers,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  type PipeTransform,
  Res,
} from '@nestjs/common';
import { SLUG_PATTERN } from '@master-commerce/dto';
import { ApiProblemResponses } from '@master-commerce/service-core';
import type { Response } from 'express';
import type { Forwarded } from './upstream.client.js';

// What every forwarding controller of the gateway uses (ADR 0021), whatever the service.

/** The answers forwarding adds to a service's own: bad input, and the service failing. */
export const ApiForwardAnswers = (upstream: string) =>
  ApiProblemResponses(
    400,
    [502, `${upstream} answered with an error`],
    [503, `${upstream} is unreachable or timed out`],
  );

/** An id in the path; checked here, so only a UUID is put into the service's path. */
export const Id = () => Param('id', new ParseUUIDPipe());
/** The service decides: `428` when missing, `412` when stale. */
export const IfMatch = () => Headers('if-match');
/** The response, for the status and `ETag` of the service's answer. */
export const Reply = () => Res({ passthrough: true });

/** The service's answer as the gateway's: same status, same `ETag`, same body. */
export function relay<T>(res: Response, forwarded: Forwarded): T {
  res.status(forwarded.status);
  if (forwarded.etag) res.setHeader('ETag', forwarded.etag);
  return forwarded.body as T;
}

/**
 * A slug in the path, checked against the slug format before it is put into the
 * service's path: `..` or `a/b` would otherwise turn into another path of the service.
 * What a malformed one answers depends on the API: `400` for a caller of the admin API,
 * `404` ("no such page") for the storefront's addresses.
 */
class ParseSlugPipe implements PipeTransform<string, string> {
  constructor(private readonly malformed: 'bad-request' | 'not-found') {}

  transform(value: string): string {
    if (value.length <= 100 && SLUG_PATTERN.test(value)) return value;
    throw this.malformed === 'not-found'
      ? new NotFoundException('No such page')
      : new BadRequestException(`"${value}" is not a slug`);
  }
}
export const Slug = (malformed: 'bad-request' | 'not-found' = 'bad-request') =>
  Param('slug', new ParseSlugPipe(malformed));
