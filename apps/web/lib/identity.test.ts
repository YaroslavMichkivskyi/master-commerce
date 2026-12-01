import { afterEach, describe, expect, it, vi } from 'vitest';
import { identity } from './identity';

// The web app's calls of the identity API through the gateway (TASK-7 contracts/http.md).
afterEach(() => vi.unstubAllGlobals());

function stub(status: number, body?: unknown, headers: Record<string, string> = {}) {
  const seen: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: URL, init: RequestInit) => {
      seen.push({ url: String(url), init });
      return Promise.resolve(
        new Response(body === undefined ? null : JSON.stringify(body), { status, headers }),
      );
    }),
  );
  return seen;
}

describe('identity calls', () => {
  it('send the access token, the version and the visitor address; never cached', async () => {
    const seen = stub(200, { id: '1' }, { etag: '"3"' });
    const answer = await identity.rename('Jan', 2, {
      accessToken: 'a.b.c',
      forwardedFor: '203.0.113.7',
    });
    expect(answer).toEqual({ kind: 'ok', data: { id: '1' }, etag: '"3"' });
    const { url, init } = seen[0]!;
    expect(url).toMatch(/\/api\/v1\/me$/);
    expect(init).toMatchObject({ method: 'PATCH', cache: 'no-store', body: '{"name":"Jan"}' });
    expect(init.headers).toMatchObject({
      authorization: 'Bearer a.b.c',
      'if-match': '"2"',
      'x-forwarded-for': '203.0.113.7',
    });
  });

  it('turn a problem into its detail and the messages per field', async () => {
    stub(400, {
      status: 400,
      detail: 'The request is invalid',
      errors: [
        { field: 'phone', messages: ['phone must be an international number'] },
        { field: 'city', messages: ['city is too short'] },
      ],
    });
    expect(await identity.addAddress({} as never, {})).toEqual({
      kind: 'problem',
      status: 400,
      detail: 'The request is invalid',
      fields: {
        phone: ['phone must be an international number'],
        city: ['city is too short'],
      },
    });
  });

  it('answer "unavailable" for a 5xx, a body that is not JSON, or no answer', async () => {
    stub(502, { status: 502 });
    expect(await identity.profile({})).toEqual({ kind: 'unavailable' });
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('<html>', { status: 200 }))),
    );
    expect(await identity.profile({})).toEqual({ kind: 'unavailable' });
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('fetch failed'))),
    );
    expect(await identity.profile({})).toEqual({ kind: 'unavailable' });
  });

  it('read an empty 204 as ok', async () => {
    stub(204);
    expect(await identity.signOut('r'.repeat(43), {})).toEqual({
      kind: 'ok',
      data: undefined,
      etag: null,
    });
  });
});
