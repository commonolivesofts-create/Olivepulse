import { expect, test } from '@playwright/test';
import { company, expectAccessible, signIn, welcome } from '../support/helpers.js';

/**
 * The floating top bar (Stage 5G part 2): grouped menus built from the permissions, keyboard dropdowns, the
 * current page in amber (also on sub-pages), the Ctrl K command palette, the full-screen menu on phones, the skip
 * link and Sign out. The open menus are scanned for accessibility in both themes.
 */
const THEMES = ['light', 'dark'];
const mainNav = (page) => page.getByRole('navigation', { name: 'Main' });
/**
 * The dropdown panel a top-bar menu button opens. Links are looked up only in there: pages have links with the same
 * names (the Reporting tree page has an "Employees" back link), and whether those were on screen yet depended on timing.
 */
const menuPanel = async (page, button) => page.locator(`[id="${await button.getAttribute('aria-controls')}"]`);
/** Waits until the page's own heading is shown, so every check starts from the loaded page. */
const pageShown = (page, title) => page.locator('main').getByRole('heading', { name: title, level: 1 }).waitFor();

test('the Admin menu works with the keyboard and marks the current page', async ({ page }) => {
  await signIn(page, company().people.admin.email);
  await welcome(page);
  const nav = mainNav(page);
  await expect(nav.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('aria-current', 'page');
  for (const name of ['Work', 'People', 'Admin']) await expect(nav.getByRole('button', { name })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Reports', exact: true })).toBeVisible();

  // Enter opens, ↓ moves into the list, Escape closes and returns to the button.
  const work = nav.getByRole('button', { name: 'Work' });
  const workMenu = await menuPanel(page, work);
  await work.focus();
  await page.keyboard.press('Enter');
  await expect(work).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(workMenu.getByRole('link', { name: 'Tasks', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(workMenu.getByRole('link', { name: 'Daily updates' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(workMenu.getByRole('link', { name: 'Projects', exact: true })).toBeFocused(); // wraps round
  await page.keyboard.press('Escape');
  await expect(work).toHaveAttribute('aria-expanded', 'false');
  await expect(work).toBeFocused();

  // ↓ on the closed button opens it on the first link; Enter follows the link.
  await page.keyboard.press('ArrowDown');
  await expect(workMenu.getByRole('link', { name: 'Tasks', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(work).toHaveAttribute('aria-expanded', 'false');

  // Sub-pages highlight their item.
  await page.goto('/employees/tree');
  await pageShown(page, 'Reporting tree');
  const people = nav.getByRole('button', { name: 'People' });
  await people.click();
  const peopleMenu = await menuPanel(page, people);
  await expect(peopleMenu.getByRole('link', { name: 'Reporting tree' })).toHaveAttribute('aria-current', 'page');
  await expect(peopleMenu.getByRole('link', { name: 'Employees', exact: true })).not.toHaveAttribute('aria-current');
  await page.goto('/reports/team-capacity');
  await expect(page).toHaveTitle(/Team capacity/);
  await expect(nav.getByRole('link', { name: 'Reports', exact: true })).toHaveAttribute('aria-current', 'page');

  for (const theme of THEMES) {
    await page.emulateMedia({ colorScheme: theme });
    const admin = nav.getByRole('button', { name: 'Admin' });
    await admin.click();
    await expect((await menuPanel(page, admin)).getByRole('link', { name: 'Audit log' })).toBeVisible();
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

test('the command palette works with the arrow keys, and opens from the phone menu', async ({ page }) => {
  await signIn(page, company().people.admin.email);
  await welcome(page);
  await page.keyboard.press('Control+k');
  const search = page.getByRole('combobox', { name: 'Search pages' });
  const highlighted = () => search.getAttribute('aria-activedescendant');
  const options = page.getByRole('option');
  const count = await options.count();
  const first = await highlighted();
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  // ↓ moves to the next option, ↑ back; ↑ on the first wraps to the last. The focus stays in the search box.
  await page.keyboard.press('ArrowDown');
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  expect(await highlighted()).not.toBe(first);
  await page.keyboard.press('ArrowUp');
  expect(await highlighted()).toBe(first);
  await page.keyboard.press('ArrowUp');
  await expect(options.nth(count - 1)).toHaveAttribute('aria-selected', 'true');
  await expect(search).toBeFocused();
  // Enter opens the highlighted page.
  await search.fill('profile');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/me\/profile$/);

  // Phone: Menu → "Search pages" closes the menu and opens the palette with 44px options.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Search pages' }).click();
  await expect(page.getByRole('dialog', { name: 'Menu' })).toHaveCount(0);
  await expect(search).toBeFocused();
  // The layout height (the on-screen box is briefly 98% while the palette rises in).
  expect(await options.first().evaluate((option) => option.offsetHeight)).toBeGreaterThanOrEqual(44);
  await search.fill('projects');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/projects$/);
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

  await page.getByRole('button', { name: /account menu for/ }).click();
  await expect(page.getByRole('link', { name: 'Profile' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Two-step sign-in' })).toHaveCount(0); // Admins only
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
});
