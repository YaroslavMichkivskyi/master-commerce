import type { SessionDto } from '@master-commerce/dto';
import { siteUrl } from './seo';

// The session of the web app (ADR 0027, spec FR-031): two cookies the browser's scripts
// cannot read, set and read only by the web server. Catalog pages never read them.

export const ACCESS_COOKIE = 'mc_at';
export const REFRESH_COOKIE = 'mc_rt';

export interface CookieOptions {
  httpOnly: true;
  sameSite: 'lax';
  path: '/';
  secure: boolean;
  /** Seconds. */
  maxAge: number;
}

export interface SessionCookie {
  name: string;
  value: string;
  options: CookieOptions;
}

/** Sent only over HTTPS once the shop is served over it; plain HTTP locally. */
const secure = (): boolean => siteUrl().startsWith('https:');

const options = (maxAge: number): CookieOptions => ({
  httpOnly: true,
  sameSite: 'lax',
  path: '/',
  secure: secure(),
  maxAge,
});

/** Seconds from `now` until `iso`, at least 0. */
const secondsUntil = (iso: string, now: number): number =>
  Math.max(0, Math.floor((Date.parse(iso) - now) / 1000));

/** The two cookies of a session; each lives as long as its token (FR-011, FR-012). */
export function sessionCookies(session: SessionDto, now = Date.now()): SessionCookie[] {
  return [
    {
      name: ACCESS_COOKIE,
      value: session.accessToken,
      options: options(secondsUntil(session.accessTokenExpiresAt, now)),
    },
    {
      name: REFRESH_COOKIE,
      value: session.refreshToken,
      options: options(secondsUntil(session.refreshTokenExpiresAt, now)),
    },
  ];
}

/** Both cookies, expired: the browser drops them. */
export function clearedCookies(): SessionCookie[] {
  return [ACCESS_COOKIE, REFRESH_COOKIE].map((name) => ({ name, value: '', options: options(0) }));
}

/**
 * Where to go after signing in (spec FR-032): a path of the shop only. `//evil.example`,
 * `/\evil.example` and full URLs would leave the shop, so they fall back to the account.
 */
export function safeNext(next: string | null | undefined, fallback = '/account'): string {
  if (!next || next.length > 2000) return fallback;
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback;
  // A control character (a newline in a header) is never part of a path we redirect to.
  if ([...next].some((ch) => ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f)) {
    return fallback;
  }
  return next;
}
