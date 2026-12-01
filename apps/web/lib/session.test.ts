import type { SessionDto } from '@master-commerce/dto';
import { afterEach, describe, expect, it } from 'vitest';
import { ACCESS_COOKIE, clearedCookies, REFRESH_COOKIE, safeNext, sessionCookies } from './session';

// ADR 0027, spec FR-031, FR-032; test cases TC-26, TC-28.
const NOW = Date.parse('2026-11-30T10:00:00Z');
const session = {
  accessToken: 'a.b.c',
  accessTokenExpiresAt: '2026-11-30T10:15:00.000Z',
  refreshToken: 'r'.repeat(43),
  refreshTokenExpiresAt: '2026-12-30T10:00:00.000Z',
  user: { id: '1', email: 'jan@example.test', name: 'Jan', role: 'customer' },
} satisfies SessionDto;

describe('the session cookies', () => {
  const site = process.env.SITE_URL;
  afterEach(() => {
    if (site === undefined) delete process.env.SITE_URL;
    else process.env.SITE_URL = site;
  });

  it('are httpOnly, SameSite=Lax, for the whole shop, each as long as its token', () => {
    process.env.SITE_URL = 'http://localhost:3000';
    const [access, refresh] = sessionCookies(session, NOW);
    expect(access).toEqual({
      name: ACCESS_COOKIE,
      value: 'a.b.c',
      options: { httpOnly: true, sameSite: 'lax', path: '/', secure: false, maxAge: 900 },
    });
    expect(refresh).toMatchObject({ name: REFRESH_COOKIE, options: { maxAge: 30 * 24 * 3600 } });
  });

  it('are Secure once the shop is served over HTTPS', () => {
    process.env.SITE_URL = 'https://shop.example';
    expect(sessionCookies(session, NOW).every((c) => c.options.secure)).toBe(true);
  });

  it('are cleared by expiring both', () => {
    expect(clearedCookies().map((c) => [c.name, c.value, c.options.maxAge])).toEqual([
      [ACCESS_COOKIE, '', 0],
      [REFRESH_COOKIE, '', 0],
    ]);
  });
});

describe('safeNext: back to a page of the shop only (FR-032, TC-26)', () => {
  it.each(['/account', '/account/addresses?x=1', '/c/ssds'])('keeps %j', (path) => {
    expect(safeNext(path)).toBe(path);
  });

  it.each([
    null,
    '',
    'https://evil.example/',
    '//evil.example/path',
    '/\\evil.example',
    'javascript:alert(1)',
    '/account\nSet-Cookie: x=1',
    `/${'a'.repeat(2001)}`,
  ])('replaces %j by the account', (next) => {
    expect(safeNext(next)).toBe('/account');
  });
});
