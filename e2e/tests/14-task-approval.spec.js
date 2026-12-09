import { expect, test } from '@playwright/test';
import { api, company, expectAccessible, signIn, welcome, useMode } from '../support/helpers.js';

/**
 * Approval for tasks created by Employees in a real browser (D-119 … D-131): the Employee chooses "Assigned by", the
 * manager finds the task on the home page, rejects it with a reason, the Employee sends it again to someone else, and
 * an Admin can switch the rule off. Every new screen is scanned for accessibility in both themes.
 */
const THEMES = ['light', 'dark'];

async function scan(page, name) {
  for (const theme of THEMES) {
    await useMode(page, theme);
    await expectAccessible(page, `${name} (${theme})`);
  }
}

/** Chooses `name` in the "Assigned by" field (inside `scope`: the page or a dialog). */
async function chooseApprover(page, scope, name) {
  await scope.getByRole('combobox', { name: /^Assigned by/ }).click();
  await page.getByRole('searchbox', { name: 'Search Assigned by' }).fill(name);
  await page.getByRole('option').filter({ hasText: name }).first().click();
}

test('an Employee sends a task for approval; the manager rejects it; it is sent again to someone else', async ({
  page,
}) => {
  const { people } = company();
  const title = `Prepare the pricing FAQ ${Date.now()}`;
  await signIn(page, people.report.email);
  await welcome(page);
  await page.goto('/tasks/new');
  await page.getByLabel('Title', { exact: true }).fill(title);
  await chooseApprover(page, page, people.manager.name);
  await scan(page, 'new task with Assigned by');
  await page.getByRole('button', { name: 'Create task' }).click();
  await expect(page.getByText(`Task created and sent to ${people.manager.name} for approval.`)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Withdraw' })).toBeVisible();
  await scan(page, 'task waiting for approval');
  const taskUrl = page.url();

  // Once sent, "Self" is no longer offered: only another approver (D-132).
  await page.getByRole('link', { name: 'Edit' }).click();
  await page.getByRole('combobox', { name: /^Assigned by/ }).click();
  await expect(page.getByRole('option').filter({ hasText: people.manager.name })).toBeVisible();
  await expect(page.getByRole('option', { name: /Self/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.goto(taskUrl);

  // The manager: on the home page and in the list, then rejects it with a reason.
  await signIn(page, people.manager.email);
  await welcome(page);
  const panel = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Waiting for your approval' }) });
  await expect(panel.getByRole('link', { name: title })).toBeVisible();
  await scan(page, 'home with approvals');
  await page.goto('/tasks/approvals');
  await expect(page.getByRole('link', { name: title })).toBeVisible();
  await page.goto(taskUrl);
  await page.getByRole('button', { name: 'Reject' }).click();
  const dialog = page.getByRole('dialog', { name: 'Reject this task?' });
  await dialog.getByRole('button', { name: 'Reject' }).click();
  await expect(dialog.getByText('Say why the task is rejected.')).toBeVisible();
  await dialog.getByLabel('Reason').fill('Too big for one task: split it per page.');
  await scan(page, 'reject dialog');
  await dialog.getByRole('button', { name: 'Reject' }).click();
  await expect(page.getByText('Task rejected.')).toBeVisible();

  // The Employee reads why and sends it again, to the Admin this time.
  await signIn(page, people.report.email);
  await welcome(page);
  await page.goto(taskUrl);
  // In the Status panel's note (the Activity list shows the reason too).
  const status = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Status' }) });
  await expect(status.getByText('Too big for one task: split it per page.')).toBeVisible();
  await scan(page, 'rejected task');
  await page.getByRole('button', { name: 'Send again' }).click();
  const again = page.getByRole('dialog', { name: 'Send for approval again' });
  await chooseApprover(page, again, people.admin.name);
  await scan(page, 'send again dialog');
  await again.getByRole('button', { name: 'Send again' }).click();
  await expect(page.getByText(`Task sent to ${people.admin.name} for approval.`)).toBeVisible();
  await expect(page.getByText(`Waiting for approval from ${people.admin.name}`)).toBeVisible();
});

test('"Self" is chosen at first: the task starts at once, with no approval (D-132)', async ({ page }) => {
  const { people } = company();
  const title = `My own small task ${Date.now()}`;
  await signIn(page, people.report.email);
  await welcome(page);
  await page.goto('/tasks/new');
  await page.getByLabel('Title', { exact: true }).fill(title);
  await expect(page.getByRole('combobox', { name: /^Assigned by/ })).toContainText('Self (no approval needed)');
  await scan(page, 'new task with Self');
  await page.getByRole('button', { name: 'Create task' }).click();
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
  await expect(page.getByText(/Waiting for approval/)).toHaveCount(0);
});

test('an Admin switches approval off and on in Settings (D-129)', async ({ page }) => {
  const { people } = company();
  await signIn(page, people.admin.email);
  await welcome(page);
  await page.goto('/admin/settings');
  // Stage 21F: an on/off switch
  const field = page.getByRole('switch', { name: 'Tasks created by Employees need approval' });
  await expect(field).toHaveAttribute('aria-checked', 'true');
  await scan(page, 'settings with task approval');
  try {
    await field.click();
    await expect(field).toHaveAttribute('aria-checked', 'false');
    await page.getByRole('button', { name: 'Save task settings' }).click();
    await expect(page.getByText('Task settings saved.')).toBeVisible();

    // Now an Employee's task starts at once, without "Assigned by".
    await signIn(page, people.report.email);
    await welcome(page);
    await page.goto('/tasks/new');
    await page.getByLabel('Title', { exact: true }).fill(`No approval needed ${Date.now()}`);
    await expect(page.getByRole('combobox', { name: /^Assigned by/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Create task' }).click();
    await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
  } finally {
    // Back on for the other tests.
    await signIn(page, people.admin.email);
    await welcome(page);
    const res = await api(page, 'PUT', '/admin/settings/tasks', { employeeTasksNeedApproval: true });
    expect(res.status).toBe(200);
  }
});
