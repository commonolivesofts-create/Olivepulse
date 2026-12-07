import { expect, test } from '@playwright/test';
import { company, signIn, welcome } from '../support/helpers.js';

/**
 * Dark and light mode (Stage 20, "Olive Pulse v2"): dark is the default, the sun/moon button in the header switches,
 * the choice is remembered in the browser, and the colours are set before the app runs (no flash of the wrong ones).
 */
const themeOf = (page) => page.evaluate(() => document.documentElement.dataset.theme);

test('starts dark, even when the system prefers light', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/login');
  expect(await themeOf(page)).toBe('dark');
});

test('the colours are set before the app runs, so they never flash', async ({ page }) => {
  // Block the app's own code: only index.html and theme-init.js run.
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.goto('/login');
  expect(await themeOf(page)).toBe('dark');
  const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(background).toBe('rgb(13, 14, 17)'); // --color-app in dark mode (#0d0e11, Stage 20)
});

test('the sun/moon button switches at once and the choice is remembered', async ({ page }) => {
  await signIn(page, company().people.admin.email);
  await welcome(page);
  expect(await themeOf(page)).toBe('dark');

  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  expect(await themeOf(page)).toBe('light');
  expect(await page.evaluate(() => localStorage.getItem('op_mode'))).toBe('light');

  // Remembered after a reload, and painted before the app runs.
  await page.reload();
  await welcome(page);
  expect(await themeOf(page)).toBe('light');
  await expect(page.getByRole('button', { name: 'Switch to dark mode' })).toBeVisible();

  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  expect(await themeOf(page)).toBe('dark');
});
