import { expect, test } from '@playwright/test';
import { company, expectAccessible, signIn, welcome } from '../support/helpers.js';

/**
 * The floating top bar (Stage 5G part 2): grouped menus built from the permissions, keyboard dropdowns, the
 * current page in amber (also on sub-pages), the Ctrl K command palette, the full-screen menu on phones, the skip
 * link and Sign out. The open menus are scanned for accessibility in both themes.
 */
const THEMES = ['light', 'dark'];
const mainNav = (page) => page.getByRole('navigation', { name: 'Main' });

test('the Admin menu works with the keyboard and marks the current page', async ({ page }) => {
  await signIn(page, company().people.admin.email);
  await welcome(page);
  const nav = mainNav(page);
  await expect(nav.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('aria-current', 'page');
  for (const name of ['Work', 'People', 'Admin']) await expect(nav.getByRole('button', { name })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Reports', exact: true })).toBeVisible();

  // Enter opens, ↓ moves into the list, Escape closes and returns to the button.
  const work = nav.getByRole('button', { name: 'Work' });
  await work.focus();
  await page.keyboard.press('Enter');
  await expect(work).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('link', { name: 'Tasks', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('link', { name: 'Daily updates' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('link', { name: 'Projects', exact: true })).toBeFocused(); // wraps round
  await page.keyboard.press('Escape');
  await expect(work).toHaveAttribute('aria-expanded', 'false');
  await expect(work).toBeFocused();

  // ↓ on the closed button opens it on the first link; Enter follows the link.
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('link', { name: 'Tasks', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(work).toHaveAttribute('aria-expanded', 'false');

  // Sub-pages highlight their item.
  await page.goto('/employees/tree');
  await nav.getByRole('button', { name: 'People' }).click();
  await expect(page.getByRole('link', { name: 'Reporting tree' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('link', { name: 'Employees', exact: true })).not.toHaveAttribute('aria-current');
  await page.goto('/reports/team-capacity');
  await expect(nav.getByRole('link', { name: 'Reports', exact: true })).toHaveAttribute('aria-current', 'page');

  for (const theme of THEMES) {
    await page.emulateMedia({ colorScheme: theme });
    await nav.getByRole('button', { name: 'Admin' }).click();
    await expect(page.getByRole('link', { name: 'Audit log' })).toBeVisible();
    await expectAccessible(page, `Admin menu open (${theme})`);
    await page.keyboard.press('Escape');
  }
});

test('Ctrl K lists only the pages the person may open', async ({ page }) => {
  const { people } = company();
  await signIn(page, people.admin.email);
  await welcome(page);
  await page.keyboard.press('Control+k');
  const search = page.getByRole('combobox', { name: 'Search pages' });
  await expect(search).toBeFocused();
  for (const theme of THEMES) {
    await page.emulateMedia({ colorScheme: theme });
    await expectAccessible(page, `command palette (${theme})`);
  }
  await search.fill('audit');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/admin\/audit$/);
  await expect(search).toHaveCount(0);

  // An Employee: no Admin pages, even when typed.
  await signIn(page, people.indirect.email);
  await welcome(page);
  await page.getByRole('button', { name: 'Search' }).click();
  await search.fill('settings');
  await expect(page.getByText('No page matches “settings”.')).toBeVisible();
  await search.fill('tasks');
  await expect(page.getByRole('option', { name: /Tasks/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(search).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Search' })).toBeFocused();
});

test('on a phone the menu opens full screen, keeps the focus inside and closes with Escape', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, company().people.admin.email);
  await welcome(page);
  await expect(mainNav(page)).toBeHidden();
  const open = page.getByRole('button', { name: 'Open menu' });
  await open.click();
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await expect(menu).toBeVisible();

  // 44px rows.
  for (const name of ['Tasks', 'Audit log', 'Profile']) {
    const box = await menu.getByRole('link', { name, exact: true }).boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  // Tab never leaves the menu.
  for (let i = 0; i < 40; i += 1) await page.keyboard.press('Tab');
  expect(await menu.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true);

  for (const theme of THEMES) {
    await page.emulateMedia({ colorScheme: theme });
    await expectAccessible(page, `phone menu (${theme})`);
  }
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(open).toBeFocused();

  await open.click();
  await menu.getByRole('link', { name: 'Projects', exact: true }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(menu).toHaveCount(0);
});

test('Skip to content, and Sign out from the avatar menu', async ({ page }) => {
  await signIn(page, company().people.manager.email);
  await welcome(page);
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();

  await page.getByRole('button', { name: /^Account:/ }).click();
  await expect(page.getByRole('link', { name: 'Profile' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Two-step sign-in' })).toHaveCount(0); // Admins only
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
});
