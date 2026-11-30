import type { AddressDto } from '@master-commerce/dto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACCESS_COOKIE } from '../lib/session';
import { render, stubGateway, thrown } from '../test/gateway-stub';
import { visitor } from '../test/request-stub';
import AddressesPage from './account/addresses/page';
import AccountLayout from './account/layout';
import AccountPage from './account/page';
import PasswordPage from './account/password/page';
import SignInPage from './sign-in/page';
import SignUpPage from './sign-up/page';

vi.mock('next/headers', async () => (await import('../test/request-stub')).nextHeaders);

// The account, sign-in and sign-up pages rendered on the server from a stubbed gateway
// (TASK-7 FR-030, FR-032; test cases TC-26, TC-27).

afterEach(() => vi.unstubAllGlobals());

const ME = '/api/v1/me';
const ADDRESSES = '/api/v1/me/addresses';
const PROFILE = {
  id: '1',
  email: 'jan@example.test',
  name: 'Jan Novak',
  role: 'customer',
  createdAt: '2026-11-02T10:00:00.000Z',
  version: 3,
};
const REFUSED = { status: 401, body: { status: 401, detail: 'Sign in' } };

const address = (over: Partial<AddressDto> = {}): AddressDto => ({
  id: 'a1',
  fullName: 'Jan Novak',
  phone: '+420601234567',
  country: 'CZ',
  city: 'Ostrava',
  postalCode: '702 00',
  line1: 'Nadrazni 1',
  line2: null,
  isDefault: true,
  version: 1,
  ...over,
});

/** The `<input>` tag of a field, whatever order its attributes come in. */
const input = (html: string, name: string) =>
  new RegExp(`<input[^>]*name="${name}"[^>]*>`).exec(html)?.[0] ?? '';

const signIn = (query: Record<string, string> = {}) =>
  SignInPage({ searchParams: Promise.resolve(query) });

describe('the profile', () => {
  it('shows name, e-mail and the date joined, asked with the session token, never cached', async () => {
    visitor({ [ACCESS_COOKIE]: 'a.b.c' });
    const seen = stubGateway({ [ME]: { body: PROFILE } });
    const html = render(await AccountPage());
    expect(html).toContain('jan@example.test');
    expect(html).toContain('November 2, 2026');
    expect(input(html, 'name')).toContain('value="Jan Novak"');
    // The version it was shown goes back with the change (If-Match).
    expect(html).toMatch(/<input type="hidden" name="version" value="3"/);
    expect(seen[0]!.init.headers).toMatchObject({ authorization: 'Bearer a.b.c' });
    expect(seen[0]!.init.cache).toBe('no-store');
  });

  it('goes to sign-in, coming back, when the token is refused', async () => {
    visitor({ [ACCESS_COOKIE]: 'old.keys.token' });
    stubGateway({ [ME]: REFUSED });
    expect(await thrown(() => AccountPage())).toBe(
      'NEXT_REDIRECT;replace;/sign-in?next=%2Faccount;307;',
    );
  });

  it('says so when identity is unavailable', async () => {
    visitor({ [ACCESS_COOKIE]: 'a.b.c' });
    stubGateway({ [ME]: { status: 503, body: { status: 503 } } });
    const html = render(await AccountPage());
    expect(html).toContain('Your account is unavailable right now');
  });

  it('has the sections and a sign-out form around every account page', () => {
    const html = render(<AccountLayout>page</AccountLayout>);
    expect(html).toContain('<nav aria-label="Account"');
    for (const href of ['/account', '/account/password', '/account/addresses']) {
      expect(html).toContain(`href="${href}"`);
    }
    expect(html).toMatch(/<form[^>]*>.*Sign out.*<\/form>/s);
  });
});

describe('the password page', () => {
  it('asks the current password and a new one the browser can suggest', () => {
    const html = render(<PasswordPage />);
    expect(input(html, 'currentPassword')).toContain('autoComplete="current-password"');
    const fresh = input(html, 'newPassword');
    expect(fresh).toContain('autoComplete="new-password"');
    expect(fresh).toContain('minLength="8"');
    expect(fresh).toContain('maxLength="128"');
  });
});

describe('the addresses', () => {
  it('lists them, the default marked and without "make default"', async () => {
    visitor({ [ACCESS_COOKIE]: 'a.b.c' });
    stubGateway({
      [ADDRESSES]: {
        body: {
          items: [
            address(),
            address({ id: 'a2', line1: 'Masarykova 5', line2: 'Flat 4', isDefault: false }),
          ],
        },
      },
    });
    const html = render(await AddressesPage());
    expect(html).toContain('Default');
    expect(html).toContain('Czechia');
    expect(html).toContain('Flat 4');
    expect(html.match(/Make default/g)).toHaveLength(1);
    expect(html.match(/>Delete</g)).toHaveLength(2);
    // Edit is a <details>: it opens without JavaScript.
    expect(html.match(/<details>/g)).toHaveLength(2);
    expect(html).toContain('Add an address');
    // The countries are the EU member states only.
    expect(html.match(/<option /g)).toHaveLength(27 * 3);
  });

  it('offers no new address at the limit of ten', async () => {
    visitor({ [ACCESS_COOKIE]: 'a.b.c' });
    const items = Array.from({ length: 10 }, (_, i) =>
      address({ id: `a${i}`, isDefault: i === 0 }),
    );
    stubGateway({ [ADDRESSES]: { body: { items } } });
    const html = render(await AddressesPage());
    expect(html).not.toContain('Add the address');
    expect(html).toContain('Delete one to add another');
  });

  it('tells that there are none yet', async () => {
    visitor({ [ACCESS_COOKIE]: 'a.b.c' });
    stubGateway({ [ADDRESSES]: { body: { items: [] } } });
    expect(render(await AddressesPage())).toContain('No addresses yet');
  });
});

describe('sign-in and sign-up', () => {
  it('shows the form with where to go after it (TC-26)', async () => {
    visitor();
    const seen = stubGateway({});
    const html = render(await signIn({ next: '/account/addresses' }));
    expect(html).toMatch(/<h1[^>]*>Sign in<\/h1>/);
    expect(html).toMatch(/<input type="hidden" name="next" value="\/account\/addresses"/);
    expect(html).toContain('href="/sign-up?next=%2Faccount%2Faddresses"');
    expect(input(html, 'password')).toContain('autoComplete="current-password"');
    // No session, no call.
    expect(seen).toHaveLength(0);
  });

  it('never sends anywhere outside the shop (TC-27)', async () => {
    visitor();
    stubGateway({});
    const html = render(await signIn({ next: '//evil.example' }));
    expect(html).toMatch(/name="next" value="\/account"/);
  });

  it('sends a signed-in visitor on, but shows the form for a token identity refuses', async () => {
    visitor({ [ACCESS_COOKIE]: 'a.b.c' });
    stubGateway({ [ME]: { body: PROFILE } });
    expect(await thrown(() => signIn({ next: '/account/password' }))).toBe(
      'NEXT_REDIRECT;replace;/account/password;307;',
    );
    stubGateway({ [ME]: REFUSED });
    expect(render(await signIn())).toContain('Sign in');
  });

  it('asks a name, an e-mail and a new password on sign-up', async () => {
    visitor();
    stubGateway({});
    const html = render(await SignUpPage({ searchParams: Promise.resolve({}) }));
    expect(html).toMatch(/<h1[^>]*>Create an account<\/h1>/);
    for (const name of ['name', 'email', 'password']) expect(html).toContain(`name="${name}"`);
    expect(input(html, 'password')).toContain('autoComplete="new-password"');
    expect(html).toContain('href="/sign-in?next=%2Faccount"');
  });
});
