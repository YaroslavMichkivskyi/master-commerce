import { expect, type Page, test } from '@playwright/test';

// TASK-7 T015: a customer's way through the account, with JavaScript (desktop) and without
// it (no-js) — the same forms post either way (ADR 0027) — and a server action posted from
// another site, which the shop refuses (cross-site request forgery).

const PASSWORD = 'a phrase of four words';

function only(project: string) {
  test.skip(!['desktop', 'no-js'].includes(project), 'desktop with JavaScript, and no-js');
}

/** An address no other run of this spec uses (both projects share one identity). */
const email = (project: string) => `${project}-${Date.now()}@example.test`;

async function signUp(page: Page, address: string) {
  await page.locator('input[name="name"]').fill('Jana Nováková');
  await page.getByLabel('E-mail').fill(address);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.locator('input[name="passwordRepeat"]').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create the account' }).click();
}

test('sign up, see the profile, add an address, sign out, sign in again', async ({
  page,
}, info) => {
  only(info.project.name);
  const address = email(info.project.name);

  // An account page sends to sign-in, from there to sign-up; both remember the way back.
  await page.goto('/account/addresses');
  await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount%2Faddresses$/);
  await page.getByRole('link', { name: 'Create an account' }).click();
  await expect(page).toHaveURL(/\/sign-up\?next=%2Faccount%2Faddresses$/);

  // A password typed differently twice is caught; what was typed stays, the passwords not.
  await page.locator('input[name="name"]').fill('Jana Nováková');
  await page.getByLabel('E-mail').fill(address);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.locator('input[name="passwordRepeat"]').fill('another phrase entirely');
  await page.getByRole('button', { name: 'Create the account' }).click();
  await expect(page.locator('main [role="alert"]')).toHaveText('The passwords do not match.');
  await expect(page.getByLabel('E-mail')).toHaveValue(address);
  await expect(page.locator('input[name="password"]')).toHaveValue('');

  await signUp(page, address);
  await expect(page).toHaveURL(/\/account\/addresses$/);
  await expect(page.getByText('No addresses yet', { exact: false })).toBeVisible();

  // The profile.
  await page.getByRole('link', { name: 'Profile' }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByText(address)).toBeVisible();

  // An address: the first one is the default.
  await page.getByRole('link', { name: 'Addresses' }).click();
  const form = page.getByRole('form', { name: 'Add an address' });
  await form.getByLabel('Full name').fill('Jana Nováková');
  await form.getByLabel('Phone').fill('+420601234567');
  await form.getByLabel('Street and number').fill('Nádražní 12');
  await form.getByLabel('City').fill('Ostrava');
  await form.getByLabel('Postal code').fill('702 00');
  await form.getByLabel('Country').selectOption('CZ');
  await form.getByRole('button', { name: 'Add the address' }).click();
  await expect(page.getByText('Nádražní 12')).toBeVisible();
  await expect(page.getByText('Default', { exact: true })).toBeVisible();

  // Sign out: home, and the account is closed again.
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(await page.context().cookies()).toEqual([]);
  await page.goto('/account');
  await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount$/);

  // A wrong password, then the right one: back where sign-in was asked for.
  await page.getByLabel('E-mail').fill(address);
  await page.locator('input[name="password"]').fill('not the password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('main [role="alert"]')).toBeVisible();
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByText(address)).toBeVisible();
});

test('a sign-up posted from another site is refused', async ({ page }, info) => {
  test.skip(info.project.name !== 'no-js', 'once; without JavaScript the form holds the action');
  const address = email('forged');

  // The form as the shop renders it, with its hidden action fields.
  await page.goto('/sign-up');
  const fields = await page
    .locator('form input')
    .evaluateAll((inputs) =>
      Object.fromEntries((inputs as HTMLInputElement[]).map((input) => [input.name, input.value])),
    );
  const post = (origin: string, address: string) =>
    page.request.post('/sign-up', {
      headers: { Origin: origin },
      multipart: {
        ...fields,
        name: 'Jan',
        email: address,
        password: PASSWORD,
        passwordRepeat: PASSWORD,
      },
      maxRedirects: 0,
    });

  // The same post from the shop's own page signs up: the fields are right.
  const own = await post(new URL(page.url()).origin, email('own'));
  expect(own.status()).toBe(303);
  expect(own.headers()['set-cookie']).toContain('mc_rt=');
  // The page's requests share the browser's cookies: a visitor without a session again.
  await page.context().clearCookies();

  // From another site it is refused, and no session is given.
  const forged = await post('https://evil.example', address);
  expect(forged.status()).toBeGreaterThanOrEqual(400);
  expect(forged.headers()['set-cookie'] ?? '').not.toContain('mc_rt=');

  // And no account came of it: signing in with it fails.
  await page.goto('/sign-in');
  await page.getByLabel('E-mail').fill(address);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('main [role="alert"]')).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in/);
});
