import { expect, test } from '@playwright/test';
import { company, expectAccessible, signIn, welcome, useMode } from '../support/helpers.js';

/**
 * The Stage 18I shell: the top navigation built from the permissions (short menus; a menu with several pages opens a
 * panel), the current page marked (also on sub-pages), the workspace switch that keeps the menus to one workspace,
 * the Ctrl K command palette, the slide-in menu on phones, the skip link and Sign out. The shell is scanned for
 * accessibility in both themes.
 */
const THEMES = ['light', 'dark'];
const mainNav = (page) => page.getByRole('navigation', { name: 'Main' }).first();
/** Waits until the page's own heading is shown, so every check starts from the loaded page. */
const pageShown = (page, title) => page.locator('main').getByRole('heading', { name: title, level: 1 }).waitFor();
/** Opens a top menu and returns the link of a page inside its panel. */
async function inMenu(page, menu, link) {
  const button = mainNav(page).getByRole('button', { name: menu, exact: true });
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  return mainNav(page).getByRole('link', { name: link, exact: true });
}

test('the top menus follow the permissions and the workspace, and mark the current page', async ({ page }) => {
  await signIn(page, company().people.admin.email);
  await welcome(page);
  const nav = mainNav(page);
  await expect(nav.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('aria-current', 'page');
  for (const name of ['Work', 'People', 'Admin'])
    await expect(nav.getByRole('button', { name, exact: true })).toBeVisible();

  await (await inMenu(page, 'Work', 'Tasks')).click();
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(await inMenu(page, 'Work', 'Tasks')).toHaveAttribute('aria-current', 'page');
  // Escape closes the panel and gives the focus back to its button.
  await page.keyboard.press('Escape');
  await expect(nav.getByRole('link', { name: 'Daily updates' })).toHaveCount(0);

  // Sub-pages highlight their item.
  await page.goto('/employees/tree');
  await pageShown(page, 'Reporting tree');
  await expect(await inMenu(page, 'People', 'Reporting tree')).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'Employees', exact: true })).not.toHaveAttribute('aria-current');
  await page.keyboard.press('Escape');

  // Attendance & HR: only HR menus and the shared ones; no Work menu, no task settings.
  await page
    .getByRole('group', { name: 'Workspace' })
    .getByRole('button', { name: /Attendance & HR/ })
    .click();
  await expect(nav.getByRole('button', { name: 'Work', exact: true })).toHaveCount(0);
  await expect(nav.getByRole('button', { name: 'Attendance', exact: true })).toBeVisible();
  await expect(await inMenu(page, 'Admin', 'Permissions')).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Settings', exact: true })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'Work calendar' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page
    .getByRole('group', { name: 'Workspace' })
    .getByRole('button', { name: /Task Operations/ })
    .click();
  await expect(nav.getByRole('button', { name: 'Work', exact: true })).toBeVisible();

  await page.goto('/admin/audit');
  await pageShown(page, 'Audit log');
  await expect(await inMenu(page, 'Admin', 'Audit log')).toHaveAttribute('aria-current', 'page');
  for (const theme of THEMES) {
    await useMode(page, theme);
    await expectAccessible(page, `Admin menu open (${theme})`);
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
    await useMode(page, theme);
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
  // Only the palette's own list: Home has an entity dropdown whose <option>s are options too (Stage 16D).
  const options = page.getByRole('listbox', { name: 'Pages' }).getByRole('option');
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

  // The menu groups pages under folding headings (Stage 19/20); open the two we measure (it remembers open ones).
  const openGroup = async (name) => {
    const heading = menu.getByRole('button', { name, exact: true });
    if ((await heading.getAttribute('aria-expanded')) !== 'true') await heading.click();
  };
  await openGroup('Work');
  await openGroup('Admin');
  // 44px rows.
  for (const name of ['Tasks', 'Audit log', 'Projects']) {
    const box = await menu.getByRole('link', { name, exact: true }).boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  // Tab never leaves the menu.
  for (let i = 0; i < 40; i += 1) await page.keyboard.press('Tab');
  expect(await menu.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true);

  for (const theme of THEMES) {
    await useMode(page, theme);
    await expectAccessible(page, `phone menu (${theme})`);
  }
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(open).toBeFocused();

  await open.click();
  await openGroup('Work');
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

  const avatar = page.getByRole('button', { name: /account menu for/ });
  await avatar.click();
  // Only inside the account menu: Home has its own "Profile" link too.
  const accountMenu = page.locator(`[id="${await avatar.getAttribute('aria-controls')}"]`);
  await expect(accountMenu.getByRole('link', { name: 'Profile' })).toBeVisible();
  await expect(accountMenu.getByRole('link', { name: 'Two-step sign-in' })).toHaveCount(0); // Admins only
  await accountMenu.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
});

test('Employees: filter pills, and a quick look in a drawer that gives the focus back', async ({ page }) => {
  const { people } = company();
  await signIn(page, people.admin.email);
  await welcome(page);
  await page.goto('/employees?role=MANAGER');
  await pageShown(page, 'Employees');

  // The role filter shows as a pill; removing it clears the filter.
  const pill = page.getByRole('button', { name: 'Remove filter Role: Manager' });
  await expect(pill).toBeVisible();
  await pill.click();
  await expect(page).not.toHaveURL(/role=/);

  const look = page.getByRole('button', { name: `Quick look: ${people.manager.name}` });
  await look.click();
  const drawer = page.getByRole('dialog', { name: people.manager.name });
  await expect(drawer.getByRole('link', { name: 'Open profile' })).toBeVisible();
  for (const theme of THEMES) {
    await useMode(page, theme);
    await expectAccessible(page, `employee quick look (${theme})`);
  }
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(look).toBeFocused();
});
