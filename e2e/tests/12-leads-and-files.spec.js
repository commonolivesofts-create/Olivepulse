import { expect, test } from '@playwright/test';
import { api, company, expectAccessible, signIn, welcome, workerOnce, nativeSelect } from '../support/helpers.js';

/**
 * Stage 6 in a real browser: an Employee who leads a project gives a task to a Manager from another team, who is
 * added to the project (D-93, D-95); a file chosen in the New task form is attached and downloads unchanged (D-103);
 * a sub-project led by someone from another team, with its notification (D-98, D-102); a file on the daily update
 * (saved as a draft first, D-109). The new screens are scanned for accessibility in both themes.
 */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

/** Picks the option whose text contains `text` (the list loads a moment after the page). */
async function choose(control, text) {
  // A dropdown (Stage 18G): use the hidden native select behind it.
  const native = nativeSelect(control);
  const select = (await native.count()) > 0 ? native : control;
  if ((await select.evaluate((el) => el.tagName)) !== 'SELECT') {
    // A SearchSelect (D-113): open it, type into the search box inside the list, click the option.
    if ((await select.getAttribute('aria-expanded')) !== 'true') await select.click();
    const list = select.page().locator(`[id="${await select.getAttribute('aria-controls')}"]`);
    await select.page().locator('input[type=search]:focus').fill(text);
    const several = (await list.getAttribute('aria-multiselectable')) === 'true';
    await list.getByRole('option').filter({ hasText: text }).first().click();
    if (several) await select.page().keyboard.press('Escape'); // a single choice closes the list itself
    return;
  }
  const option = select.locator('option', { hasText: text }).first();
  await option.waitFor({ state: 'attached' });
  await select.selectOption(await option.getAttribute('value'), { force: true });
}

async function ledProject(page, people) {
  const project = (
    await api(page, 'POST', '/projects', {
      name: `Lead project ${Date.now()}`,
      ownerEmployeeId: people.manager.employeeId,
    })
  ).body.data;
  await api(page, 'POST', `/projects/${project.id}/members`, {
    employeeId: people.report.employeeId,
    memberRole: 'LEAD',
  });
  return project;
}

test('a project Lead gives a task with a file to a Manager outside the project', async ({ page }) => {
  const { people } = company();
  await signIn(page, people.admin.email);
  await welcome(page);
  const project = await ledProject(page, people);

  await signIn(page, people.report.email);
  await welcome(page);
  await page.goto(`/tasks/new?projectId=${project.id}`);
  await page.getByLabel('Title', { exact: true }).fill('Check the pricing copy');
  await choose(page.getByRole('combobox', { name: 'Assignee' }), people.peerManager.name);
  await expect(page.getByText('This person will be added to the project as a member.')).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({ name: 'copy.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByText('copy.png')).toBeVisible();
  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: theme });
    await expectAccessible(page, `new task with a Lead's choice (${theme})`);
  }
  // The search inside the list (D-113), by keyboard only, scanned while the list is open (the person chosen above
  // shows as a pill; Escape closes the list without changing anything).
  const assignee = page.getByRole('combobox', { name: /^Assignee/ });
  await assignee.focus();
  await page.keyboard.press('ArrowDown');
  const search = page.getByRole('searchbox', { name: 'Search Assignees' });
  await expect(search).toBeFocused();
  await expect(assignee).toHaveAttribute('aria-expanded', 'true');
  await search.fill(people.peerManager.name);
  const listbox = page.getByRole('listbox', { name: 'Assignees' });
  await expect(listbox.getByRole('option').filter({ hasText: people.peerManager.name })).toBeVisible();
  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: theme });
    await expectAccessible(page, `assignee list open (${theme})`);
  }
  await page.keyboard.press('Escape');
  await expect(listbox).toBeHidden();
  await expect(assignee).toBeFocused();
  await expect(
    page.getByRole('list', { name: 'Assignees: chosen' }).getByText(people.peerManager.name, { exact: true }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Create task' }).click();
  await expect(page.getByText(/was added to the project/)).toBeVisible();
  const link = page.getByRole('link', { name: 'copy.png' });
  await expect(link).toBeVisible();
  const file = await page.request.get(await link.getAttribute('href'));
  expect(file.status()).toBe(200);
  expect(await file.body()).toEqual(PNG);
  expect(file.headers()['x-content-type-options']).toBe('nosniff');
  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: theme });
    await expectAccessible(page, `task with a file (${theme})`);
  }

  const members = (await api(page, 'GET', `/projects/${project.id}`)).body.data.members.map((m) => m.employeeId);
  expect(members).toContain(people.peerManager.employeeId);
});

test('a sub-project led by someone from another team, and a file on the daily update', async ({ page }) => {
  const { people } = company();
  await signIn(page, people.admin.email);
  await welcome(page);
  const project = await ledProject(page, people);

  await signIn(page, people.report.email);
  await welcome(page);
  await page.goto(`/projects/${project.id}/sub-projects/new`);
  await page.getByLabel('Name', { exact: true }).fill('Pricing page');
  await choose(page.getByRole('combobox', { name: /^Leads/ }), people.peerReport.name);
  await expect(
    page.getByRole('list', { name: 'Leads: chosen' }).getByText(people.peerReport.name, { exact: true }),
  ).toBeVisible();
  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: theme });
    await expectAccessible(page, `new sub-project (${theme})`);
  }
  await page.getByRole('button', { name: 'Create sub-project' }).click();
  await expect(page.getByText('Sub-project created.')).toBeVisible();
  await expect(page.getByText(`Sub-project of ${project.projectCode}`)).toBeVisible();

  workerOnce();
  await signIn(page, people.peerReport.email);
  await welcome(page);
  const inbox = (await api(page, 'GET', '/notifications/mine')).body.data.map((n) => n.title);
  expect(inbox.some((title) => title.startsWith('Project Lead:') && title.endsWith('Pricing page'))).toBe(true);

  await page.goto('/daily-updates/today');
  await page.locator('input[type=file]').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Pricing agreed.\n'),
  });
  await expect(page.getByRole('link', { name: 'notes.txt' })).toBeVisible();
  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: theme });
    await expectAccessible(page, `daily update with a file (${theme})`);
  }
});
