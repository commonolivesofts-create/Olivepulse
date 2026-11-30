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

  // Desktop (Grove, 16C): 32px controls and tabs, 26px segments, 38px comfortable / 30px compact table rows
  expect(await heightOf(page.getByRole('button', { name: 'Primary' }))).toBe(32);
  expect(await heightOf(page.getByRole('textbox', { name: 'Display name' }))).toBe(32);
  expect(await heightOf(page.getByRole('navigation', { name: 'Example tabs' }).getByRole('link'))).toBe(32);
  expect(await heightOf(page.getByRole('button', { name: 'Cards' }))).toBe(26);
  const box = page.getByRole('checkbox', { name: 'Checkbox', exact: true });
  expect(await heightOf(box)).toBe(20);
  expect(await widthOf(box)).toBe(20);
  const dataRow = page.getByRole('row', { name: /Test Person/ });
  expect(await heightOf(dataRow)).toBe(38);
  await page.getByRole('button', { name: 'Compact' }).click();
  expect(await heightOf(dataRow)).toBe(30);
  await page.getByRole('button', { name: 'Comfortable' }).click();
  // Grove shell (16B): 40px rail buttons, 32px sub-menu links, 48px header
  expect(await heightOf(page.getByRole('navigation', { name: 'Modules' }).getByRole('link', { name: 'Admin' }))).toBe(
    40,
  );
  expect(
    await heightOf(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Style guide' })),
  ).toBe(32);
  expect(await heightOf(page.locator('header'))).toBe(48);

  // Phone: every tap target at least 44px
  await page.setViewportSize({ width: 390, height: 844 });
  for (const target of [
    page.getByRole('button', { name: 'Primary' }),
    page.getByRole('textbox', { name: 'Display name' }),
    page.getByRole('navigation', { name: 'Example tabs' }).getByRole('link'),
    page.getByRole('button', { name: 'Cards' }),
    page.getByRole('button', { name: 'Open menu' }),
    page.getByRole('link', { name: 'OlivePulse home' }),
    page.getByRole('columnheader', { name: /Name/ }).getByRole('button'),
  ])
    expect(await heightOf(target)).toBeGreaterThanOrEqual(44);
  expect(await widthOf(page.getByRole('button', { name: 'Show password' }))).toBeGreaterThanOrEqual(44);
});
