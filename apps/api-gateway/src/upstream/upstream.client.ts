import { correlationHeaders } from '@master-commerce/service-core';
import {
  UpstreamBadResponseError,
  UpstreamProblem,
  UpstreamUnavailableError,
} from './upstream.errors.js';

// One way to call a service behind the gateway (ADR 0021, research R-11): every client
// of a service (catalog, identity, …) extends this, so the timeouts, the error mapping
// and the headers that go along are the same for all.

export type ForwardMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export interface ForwardRequest {
  /** The service's path, e.g. `/admin/brands/<id>`; ids are validated by the caller. */
  path: string;
  /** Defined values only; each is sent as its string form. */
  query?: object;
  body?: unknown;
  ifMatch?: string;
}

/** A `2xx` of the service, to be answered as is. */
export interface Forwarded {
  status: number;
  /** `undefined` for `204`. */
  body: unknown;
  etag: string | null;
}

export abstract class UpstreamClient {
  /**
   * @param upstream the service's name, in error messages and logs
   * @param baseUrl where it answers
   * @param timeoutMs how long a call may take, the body included
   */
  protected constructor(
    protected readonly upstream: string,
    private readonly baseUrl: string,
    private readonly timeoutMs: number,
  ) {}

  /**
   * Sends a request on to the service (ADR 0021): a `2xx` comes back with its body and
   * `ETag`; a `4xx` problem is the answer and is thrown as such (status, detail,
   * `errors[]`); a `5xx` or an unusable answer → `502`; no answer in time → `503`.
   */
  async forward(method: ForwardMethod, request: ForwardRequest): Promise<Forwarded> {
    const url = new URL(request.path, this.baseUrl);
    for (const [key, value] of Object.entries(request.query ?? {})) {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    }
    const hasBody = request.body !== undefined;
    const res = await this.send(url, {
      method,
      headers: {
        ...(hasBody ? { 'content-type': 'application/json' } : {}),
        ...(request.ifMatch === undefined ? {} : { 'if-match': request.ifMatch }),
      },
      ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
    });

    if (res.status >= 400 && res.status < 500) {
      throw UpstreamProblem.from(res.status, await this.readJson(res).catch(() => undefined));
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      throw new UpstreamBadResponseError(this.upstream, `HTTP ${res.status}`);
    }
    const body = res.status === 204 ? undefined : await this.readJson(res);
    return { status: res.status, body, etag: res.headers.get('etag') };
  }

  /** The JSON body of a `GET` that must succeed; anything else → `502` / `503`. */
  protected async get(path: string): Promise<unknown> {
    const res = await this.send(new URL(path, this.baseUrl), { method: 'GET' });
    if (!res.ok) {
      // The error body is not used; cancel it so the connection is freed at once.
      await res.body?.cancel().catch(() => undefined);
      throw new UpstreamBadResponseError(this.upstream, `HTTP ${res.status}`);
    }
    return this.readJson(res);
  }

  private async send(url: URL, init: RequestInit & { headers?: Record<string, string> }) {
    try {
      return await fetch(url, {
        ...init,
        // The request id and the verified user go along (FR-012, ADR 0026); nothing
        // the client sent is passed on.
        headers: { accept: 'application/json', ...init.headers, ...correlationHeaders() },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      throw new UpstreamUnavailableError(this.upstream, { cause: error });
    }
  }

  private async readJson(res: Response): Promise<unknown> {
    try {
      return await res.json();
    } catch (error) {
      // The timeout also covers reading the body: a slow body is "unavailable", not "bad".
      if (isAbort(error)) throw new UpstreamUnavailableError(this.upstream, { cause: error });
      throw new UpstreamBadResponseError(this.upstream, 'body is not JSON');
    }
  }
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
}
