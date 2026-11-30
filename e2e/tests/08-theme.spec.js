import { expect, test } from '@playwright/test';
import { company, signIn, welcome } from '../support/helpers.js';

/**
 * Light and dark theme (Stage 5G, Amendment 7.2-B): follows the system setting until the person chooses, the
 * choice is remembered in the browser, and the theme is set before the app runs (no flash of the wrong one).
 */
const themeOf = (page) => page.evaluate(() => document.documentElement.dataset.theme);

test('follows the system setting before anyone chooses', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/login');
  expect(await themeOf(page)).toBe('dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => themeOf(page)).toBe('light');
});

test('the theme is set before the app runs, so it never flashes', async ({ page }) => {
  // Block the app's own code: only index.html and theme-init.js run.
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/login');
  expect(await themeOf(page)).toBe('dark');
  const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(background).toBe('rgb(11, 15, 22)'); // --color-app in the dark theme (#0b0f16, Navy & Gold)
});

test('the sun/moon button switches at once and the choice is remembered', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await signIn(page, company().people.admin.email);
  await welcome(page);
  expect(await themeOf(page)).toBe('light');

  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  expect(await themeOf(page)).toBe('dark');
  expect(await page.evaluate(() => localStorage.getItem('op_theme'))).toBe('dark');

  // Remembered after a reload, even though the system still says light.
  await page.reload();
  await welcome(page);
  expect(await themeOf(page)).toBe('dark');
  await expect(page.getByRole('button', { name: 'Switch to light theme' })).toBeVisible();

  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  expect(await themeOf(page)).toBe('light');
});
