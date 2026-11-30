import { afterEach, describe, expect, it, vi } from 'vitest';
import { redirectedTo, stubGateway, thrown } from '../../test/gateway-stub';
import { visitor } from '../../test/request-stub';
import { IDLE } from '../form-state';
import { ACCESS_COOKIE, REFRESH_COOKIE } from '../session';
import { addAddress, changePassword, deleteAddress, rename } from './account';
import { signIn, signOut, signUp } from './session';

vi.mock('next/headers', async () => (await import('../../test/request-stub')).nextHeaders);
const revalidated = vi.hoisted(() => [] as string[]);
vi.mock('next/cache', () => ({ revalidatePath: (path: string) => revalidated.push(path) }));

// The server actions of the forms (TASK-7 FR-030, FR-031; ADR 0027): what they send to the
// gateway, the cookies they set, the answer the form shows.

afterEach(() => {
  vi.unstubAllGlobals();
  revalidated.length = 0;
});

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};

const SESSION = {
  accessToken: 'new.access.token',
  accessTokenExpiresAt: new Date(Date.now() + 900_000).toISOString(),
  refreshToken: 'n'.repeat(43),
  refreshTokenExpiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  user: { id: '1', email: 'jan@example.test', name: 'Jan', role: 'customer' },
};
const REFRESH = 'r'.repeat(43);
const body = (init: RequestInit) => JSON.parse(init.body as string) as unknown;

describe('sign-in and sign-up', () => {
  it('sign in: sets both cookies httpOnly and goes to `next` (US-2)', async () => {
    const set = visitor();
    const seen = stubGateway({ '/api/v1/auth/sign-in': { body: SESSION } });
    const digest = await thrown(() =>
      signIn(IDLE, form({ email: 'jan@example.test', password: 'pw', next: '/account/addresses' })),
    );
    expect(redirectedTo(digest)).toBe('/account/addresses');
    expect(body(seen[0]!.init)).toEqual({ email: 'jan@example.test', password: 'pw' });
    // The visitor's address goes along for the limit; no old token does.
    expect(seen[0]!.init.headers).toMatchObject({ 'x-forwarded-for': '203.0.113.7' });
    expect(seen[0]!.init.headers).not.toHaveProperty('authorization');
    expect(set.map((c) => [c.name, c.value, c.options.httpOnly])).toEqual([
      [ACCESS_COOKIE, 'new.access.token', true],
      [REFRESH_COOKIE, 'n'.repeat(43), true],
    ]);
  });

  it('sign in: a wrong password keeps the e-mail, never the password, and sets nothing', async () => {
    const set = visitor();
    stubGateway({
      '/api/v1/auth/sign-in': {
        status: 401,
        body: { status: 401, detail: 'E-mail or password is wrong' },
      },
    });
    const state = await signIn(IDLE, form({ email: 'jan@example.test', password: 'bad' }));
    expect(state).toEqual({
      status: 'error',
      message: 'E-mail or password is wrong',
      fields: {},
      values: { email: 'jan@example.test' },
    });
    expect(set).toEqual([]);
  });

  it('sign up: names the fields that broke a rule (US-1)', async () => {
    visitor();
    stubGateway({
      '/api/v1/auth/sign-up': {
        status: 400,
        body: {
          status: 400,
          detail: 'The request is invalid',
          errors: [{ field: 'password', messages: ['password must be 8 to 128 characters long'] }],
        },
      },
    });
    const state = await signUp(
      IDLE,
      form({
        name: 'Jan',
        email: 'jan@example.test',
        password: 'short',
        passwordRepeat: 'short',
      }),
    );
    expect(state.fields).toEqual({ password: ['Password must be 8 to 128 characters long'] });
    expect(state.values).toEqual({ email: 'jan@example.test', name: 'Jan' });
  });

  it('sign up: goes to the account by default, never outside the shop', async () => {
    visitor();
    stubGateway({ '/api/v1/auth/sign-up': { status: 201, body: SESSION } });
    const digest = await thrown(() =>
      signUp(
        IDLE,
        form({
          name: 'Jan',
          email: 'j@example.test',
          password: 'p'.repeat(8),
          passwordRepeat: 'p'.repeat(8),
          next: '//evil.example',
        }),
      ),
    );
    expect(redirectedTo(digest)).toBe('/account');
  });

  it('sign up: a password typed differently twice never reaches identity', async () => {
    visitor();
    const seen = stubGateway({});
    const state = await signUp(
      IDLE,
      form({
        name: 'Jan',
        email: 'jan@example.test',
        password: 'p'.repeat(8),
        passwordRepeat: 'q'.repeat(8),
      }),
    );
    expect(seen).toEqual([]);
    expect(state.status).toBe('error');
    expect(state.fields).toEqual({ passwordRepeat: ['Type the same password twice.'] });
    expect(state.values).toEqual({ email: 'jan@example.test', name: 'Jan' });
  });

  it('says "unavailable" when identity does not answer', async () => {
    visitor();
    stubGateway({ '/api/v1/auth/sign-in': { status: 503, body: { status: 503 } } });
    const state = await signIn(IDLE, form({ email: 'jan@example.test', password: 'pw' }));
    expect(state.message).toMatch(/unavailable right now/);
  });

  it('sign out: revokes the refresh token, clears both cookies, goes home (US-2)', async () => {
    const set = visitor({ [ACCESS_COOKIE]: 'a.b.c', [REFRESH_COOKIE]: REFRESH });
    const seen = stubGateway({ '/api/v1/auth/sign-out': { status: 204, body: null } });
    expect(redirectedTo(await thrown(() => signOut()))).toBe('/');
    expect(body(seen[0]!.init)).toEqual({ refreshToken: REFRESH });
    expect(set.map((c) => [c.name, c.value, c.options.maxAge])).toEqual([
      [ACCESS_COOKIE, '', 0],
      [REFRESH_COOKIE, '', 0],
    ]);
  });
});

describe('the account forms', () => {
  it('rename: sends the version shown, then re-reads the profile', async () => {
    visitor({ [ACCESS_COOKIE]: 'a.b.c' });
    const seen = stubGateway({ '/api/v1/me': { body: { name: 'Jan N.' } } });
    const state = await rename(IDLE, form({ name: 'Jan N.', version: '3' }));
    expect(state).toEqual({ status: 'done', message: 'Your name is saved.' });
    expect(seen[0]!.init.headers).toMatchObject({
      authorization: 'Bearer a.b.c',
      'if-match': '"3"',
    });
    expect(revalidated).toEqual(['/account']);
  });

  it('a change made elsewhere meanwhile is refused and the page re-read (412)', async () => {
    visitor({ [ACCESS_COOKIE]: 'a.b.c' });
    stubGateway({
      '/api/v1/me': { status: 412, body: { status: 412, detail: 'Changed by someone else' } },
    });
    const state = await rename(IDLE, form({ name: 'Jan', version: '2' }));
    expect(state.status).toBe('error');
    expect(state.values).toEqual({ name: 'Jan' });
    expect(revalidated).toEqual(['/account']);
  });

  it('a refused token sends to sign-in, back to the same page', async () => {
    visitor({ [ACCESS_COOKIE]: 'a.b.c' });
    stubGateway({ '/api/v1/me/addresses/a1': { status: 401, body: { status: 401 } } });
    expect(
      redirectedTo(await thrown(() => deleteAddress(IDLE, form({ id: 'a1', version: '1' })))),
    ).toBe('/sign-in?next=%2Faccount%2Faddresses');
  });

  it('password: keeps this session — its refresh token goes along (US-3)', async () => {
    visitor({ [ACCESS_COOKIE]: 'a.b.c', [REFRESH_COOKIE]: REFRESH });
    const seen = stubGateway({ '/api/v1/me/password': { status: 204, body: null } });
    const state = await changePassword(
      IDLE,
      form({
        currentPassword: 'old-pass',
        newPassword: 'new-pass-phrase',
        newPasswordRepeat: 'new-pass-phrase',
      }),
    );
    expect(state.status).toBe('done');
    expect(body(seen[0]!.init)).toEqual({
      currentPassword: 'old-pass',
      newPassword: 'new-pass-phrase',
      refreshToken: REFRESH,
    });
  });

  it('password: a new password typed differently twice is not sent', async () => {
    visitor({ [ACCESS_COOKIE]: 'a.b.c', [REFRESH_COOKIE]: REFRESH });
    const seen = stubGateway({});
    const state = await changePassword(
      IDLE,
      form({
        currentPassword: 'old-pass',
        newPassword: 'new-pass-1',
        newPasswordRepeat: 'new-pass-2',
      }),
    );
    expect(seen).toEqual([]);
    expect(state.fields).toEqual({ newPasswordRepeat: ['Type the same password twice.'] });
  });

  it('add address: the box makes it the default; what was typed comes back on an error', async () => {
    visitor({ [ACCESS_COOKIE]: 'a.b.c' });
    const seen = stubGateway({
      '/api/v1/me/addresses': {
        status: 400,
        body: {
          status: 400,
          detail: 'The request is invalid',
          errors: [{ field: 'phone', messages: ['phone must be an international number'] }],
        },
      },
    });
    const fields = {
      fullName: 'Jan',
      phone: '601',
      country: 'CZ',
      city: 'Ostrava',
      postalCode: '702 00',
      line1: 'Nadrazni 1',
      line2: '',
    };
    const state = await addAddress(IDLE, form({ ...fields, isDefault: 'on' }));
    expect(body(seen[0]!.init)).toEqual({ ...fields, isDefault: true });
    expect(state.fields).toEqual({ phone: ['Phone must be an international number'] });
    expect(state.values).toEqual(fields);
  });
});
