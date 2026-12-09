import { expect, test } from '@playwright/test';
import { company, signIn, welcome } from '../support/helpers.js';

/**
 * Exact sizes (Stage 5G size audit). The root text size is 14px, so Tailwind's numbered sizes are 12.5% smaller
 * than their usual px (h-9 = 31.5px). The sizes promised in the docs come from px tokens; this test measures them
 * on the style guide so a rem slip cannot come back unnoticed.
 */
const heightOf = async (locator) => Math.round((await locator.first().boundingBox()).height * 10) / 10;
const widthOf = async (locator) => Math.round((await locator.first().boundingBox()).width * 10) / 10;

test('controls, menu items, tabs and the checkbox have their promised sizes', async ({ page }) => {
  await signIn(page, company().people.admin.email);
  await welcome(page);
  await page.goto('/style-guide');
  await page.getByRole('heading', { name: 'Style guide' }).waitFor();

  // Desktop (Stage 20): 34px controls, 38px underlined tabs, 28px segments, 48px comfortable / 32px compact rows
  expect(await heightOf(page.getByRole('button', { name: 'Primary' }))).toBe(34);
  expect(await heightOf(page.getByRole('textbox', { name: 'Display name' }))).toBe(34);
  expect(await heightOf(page.getByRole('navigation', { name: 'Example tabs' }).getByRole('link'))).toBe(38);
  expect(await heightOf(page.getByRole('button', { name: 'Cards' }))).toBe(28);
  const box = page.getByRole('checkbox', { name: 'Checkbox', exact: true });
  expect(await heightOf(box)).toBe(20);
  expect(await widthOf(box)).toBe(20);
  const dataRow = page.getByRole('row', { name: /Test Person/ });
  expect(await heightOf(dataRow)).toBe(48); // Stage 21H: room for an avatar and a second line
  await page.getByRole('button', { name: 'Compact' }).click();
  expect(await heightOf(dataRow)).toBe(32);
  await page.getByRole('button', { name: 'Comfortable' }).click();
  // Stage 20 shell: underlined tabs in the header's second row (icon line + 10px above + 12px below)
  expect(await heightOf(page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Admin' }))).toBe(
    38.3,
  );

  // Phone: every tap target at least 44px
  await page.setViewportSize({ width: 390, height: 844 });
  for (const target of [
    page.getByRole('button', { name: 'Primary' }),
    page.getByRole('textbox', { name: 'Display name' }),
    page.getByRole('navigation', { name: 'Example tabs' }).getByRole('link'),
    page.getByRole('button', { name: 'Cards' }),
    page.getByRole('button', { name: 'Open menu' }),
    page.getByRole('button', { name: 'Search pages' }),
    page.getByRole('columnheader', { name: /Name/ }).getByRole('button'),
  ])
    expect(await heightOf(target)).toBeGreaterThanOrEqual(44);
  expect(await widthOf(page.getByRole('button', { name: 'Show password' }))).toBeGreaterThanOrEqual(44);
});
