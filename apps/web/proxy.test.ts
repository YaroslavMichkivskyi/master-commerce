import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACCESS_COOKIE, REFRESH_COOKIE } from './lib/session';
import { config, proxy } from './proxy';

// ADR 0027, spec FR-031, FR-032; test cases TC-06, TC-07, TC-26.
afterEach(() => vi.unstubAllGlobals());

const SITE = 'http://localhost:3000';
const request = (path: string, cookies: Record<string, string> = {}) =>
  new NextRequest(new URL(path, SITE), {
    headers: {
      cookie: Object.entries(cookies)
        .map(([k, v]) => `${k}=${v}`)
        .join('; '),
      'x-forwarded-for': '203.0.113.7',
    },
  });

const SESSION = {
  accessToken: 'new.access.token',
  accessTokenExpiresAt: new Date(Date.now() + 900_000).toISOString(),
  refreshToken: 'n'.repeat(43),
  refreshTokenExpiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  user: { id: '1', email: 'jan@example.test', name: 'Jan', role: 'customer' },
};

function gateway(status: number, body?: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: URL, init: RequestInit) => {
      calls.push({ url: String(url), init });
      return Promise.resolve(new Response(body ? JSON.stringify(body) : null, { status }));
    }),
  );
  return calls;
}

const setCookies = (res: Response) => res.headers.getSetCookie();

describe('proxy.ts', () => {
  it('runs only for the account and the sign-in / sign-up pages, never a catalog page', () => {
    expect(config.matcher).toEqual(['/account/:path*', '/account', '/sign-in', '/sign-up']);
  });

  it('lets a visitor with an access cookie through, untouched', async () => {
    const calls = gateway(500);
    const res = await proxy(request('/account', { [ACCESS_COOKIE]: 'a.b.c' }));
    expect(res.headers.get('x-middleware-next')).toBe('1');
    expect(calls).toHaveLength(0);
  });

  it('sends a visitor without a session to sign-in, coming back afterwards (TC-26)', async () => {
    const res = await proxy(request('/account/addresses?tab=1'));
    expect(res.status).toBe(307);
    const to = new URL(res.headers.get('location')!);
    expect(to.pathname).toBe('/sign-in');
    expect(to.searchParams.get('next')).toBe('/account/addresses?tab=1');
  });

  it('renews an expired access token with the refresh token (TC-06)', async () => {
    const calls = gateway(200, SESSION);
    const res = await proxy(request('/account', { [REFRESH_COOKIE]: 'o'.repeat(43) }));
    expect(calls[0]!.url).toMatch(/\/api\/v1\/auth\/refresh$/);
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ refreshToken: 'o'.repeat(43) });
    expect(calls[0]!.init.headers).toMatchObject({ 'x-forwarded-for': '203.0.113.7' });
    // The browser gets both new cookies, httpOnly…
    const set = setCookies(res).join('\n');
    expect(set).toMatch(new RegExp(`${ACCESS_COOKIE}=new\\.access\\.token;.*HttpOnly`, 'i'));
    expect(set).toMatch(new RegExp(`${REFRESH_COOKIE}=n{43};.*HttpOnly`, 'i'));
    expect(set).toMatch(/SameSite=lax/i);
    // …and the page renders with them already.
    expect(res.headers.get('x-middleware-override-headers')).toContain('cookie');
    expect(res.headers.get('x-middleware-request-cookie')).toContain(
      `${ACCESS_COOKIE}=new.access.token`,
    );
  });

  it('clears both cookies and sends to sign-in when the refresh is refused (TC-07)', async () => {
    gateway(401, { status: 401, detail: 'The session has ended; sign in again' });
    const res = await proxy(request('/account', { [REFRESH_COOKIE]: 'o'.repeat(43) }));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get('location')!).pathname).toBe('/sign-in');
    const set = setCookies(res);
    expect(set.some((c) => c.startsWith(`${ACCESS_COOKIE}=;`) && /Max-Age=0/i.test(c))).toBe(true);
    expect(set.some((c) => c.startsWith(`${REFRESH_COOKIE}=;`) && /Max-Age=0/i.test(c))).toBe(true);
  });

  it('keeps the session when identity is unavailable: the page says so', async () => {
    gateway(503);
    const res = await proxy(request('/account', { [REFRESH_COOKIE]: 'o'.repeat(43) }));
    expect(res.headers.get('x-middleware-next')).toBe('1');
    expect(setCookies(res)).toEqual([]);
  });

  it('leaves sign-in and sign-up to their pages, renewing a session found there', async () => {
    gateway(500);
    for (const path of ['/sign-in', '/sign-up']) {
      // A cookie alone proves nothing: the page asks identity (no loop on a token of old keys).
      const withAccess = await proxy(request(path, { [ACCESS_COOKIE]: 'a.b.c' }));
      expect(withAccess.headers.get('x-middleware-next')).toBe('1');
      expect((await proxy(request(path))).headers.get('x-middleware-next')).toBe('1');
    }
    gateway(200, SESSION);
    const renewed = await proxy(request('/sign-in', { [REFRESH_COOKIE]: 'o'.repeat(43) }));
    expect(setCookies(renewed).join('\n')).toContain(`${ACCESS_COOKIE}=new.access.token`);
    gateway(401, { status: 401, detail: 'The session has ended; sign in again' });
    const refused = await proxy(request('/sign-in', { [REFRESH_COOKIE]: 'o'.repeat(43) }));
    expect(refused.headers.get('x-middleware-next')).toBe('1');
    expect(refused.headers.getSetCookie().some((c) => /Max-Age=0/i.test(c))).toBe(true);
  });
});
