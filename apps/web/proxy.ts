import { type NextRequest, NextResponse } from 'next/server';
import { identity } from './lib/identity';
import {
  ACCESS_COOKIE,
  clearedCookies,
  REFRESH_COOKIE,
  safeNext,
  type SessionCookie,
  sessionCookies,
} from './lib/session';

// The session at the door of the account pages and of sign-in / sign-up (ADR 0027, spec
// FR-031, FR-032), before they render:
// - an access cookie: on to the page;
// - only a refresh cookie: renewed through the gateway, both cookies set on the answer
//   and on the request the page sees; refused → both cleared, an account page goes to
//   sign-in;
// - neither: an account page goes to sign-in, coming back to it afterwards.
// Whether a signed-in visitor skips sign-in is the page's decision: only identity can
// tell a live token from one of old keys, and a cookie alone would loop between the two.
// Catalog pages are outside the matcher: they never touch the session.

export const config = { matcher: ['/account/:path*', '/account', '/sign-in', '/sign-up'] };

const isAccount = (path: string) => path === '/account' || path.startsWith('/account/');

function signInFor(request: NextRequest): NextResponse {
  const url = new URL('/sign-in', request.url);
  url.searchParams.set('next', safeNext(request.nextUrl.pathname + request.nextUrl.search));
  return NextResponse.redirect(url);
}

function withCookies(response: NextResponse, cookies: SessionCookie[]): NextResponse {
  for (const c of cookies) response.cookies.set(c.name, c.value, c.options);
  return response;
}

/** The request as the page will see it: these cookies replaced or added. */
function requestWith(request: NextRequest, cookies: SessionCookie[]): Headers {
  const jar = new Map(request.cookies.getAll().map((c) => [c.name, c.value]));
  for (const c of cookies) jar.set(c.name, c.value);
  const headers = new Headers(request.headers);
  headers.set(
    'cookie',
    [...jar].map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('; '),
  );
  return headers;
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const account = isAccount(request.nextUrl.pathname);
  const access = request.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;

  if (access) return NextResponse.next();
  if (!refresh) return account ? signInFor(request) : NextResponse.next();

  const renewed = await identity.refresh(refresh, {
    forwardedFor: request.headers.get('x-forwarded-for'),
  });
  if (renewed.kind === 'ok') {
    const cookies = sessionCookies(renewed.data);
    return withCookies(
      NextResponse.next({ request: { headers: requestWith(request, cookies) } }),
      cookies,
    );
  }
  if (renewed.kind === 'problem') {
    return withCookies(account ? signInFor(request) : NextResponse.next(), clearedCookies());
  }
  // Identity is unavailable: the page renders and says so; the session is kept.
  return NextResponse.next();
}
