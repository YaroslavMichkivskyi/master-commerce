import { expect, look, test } from './fixtures';

// TASK-7: sign-in and sign-up at every width, as a visitor without a session sees them
// (this stack has no identity; the signed-in pages are covered by the journey, T015), and
// an account page sending such a visitor to sign-in (TC-26).

test('sign-in', async ({ page }) => {
  await page.goto('/sign-in');
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  await look(page, 'sign-in');
});

test('sign-up', async ({ page }) => {
  await page.goto('/sign-up');
  await expect(page.getByRole('heading', { level: 1, name: 'Create an account' })).toBeVisible();
  await look(page, 'sign-up');
});

test.describe('dark', () => {
  test.use({ colorScheme: 'dark' });
  test('sign-up in the dark theme', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'dark: desktop only');
    await page.goto('/sign-up');
    await look(page, 'sign-up-dark');
  });
});

test('the password can be shown and hidden again', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'once');
  await page.goto('/sign-in');
  const field = page.locator('input[name="password"]');
  const button = page.getByRole('button', { name: 'Show the password' });
  await field.fill('a phrase');
  await expect(field).toHaveAttribute('type', 'password');
  await button.click();
  await expect(field).toHaveAttribute('type', 'text');
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await button.click();
  await expect(field).toHaveAttribute('type', 'password');
});

test('an account page without a session goes to sign-in and remembers itself', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'once');
  await page.goto('/account/addresses');
  await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount%2Faddresses$/);
  await expect(page.locator('input[name="next"]')).toHaveValue('/account/addresses');
});
