import { expect, test } from '@playwright/test';
import { api, company, signIn, welcome } from '../support/helpers.js';

/**
 * Master prompt acceptance 2 and 3 (AC-03, AC-04): a Manager sees only themselves and their tree, and records
 * of peers are concealed even when the address is typed directly; an Employee can only assign to themselves.
 */
test('a Manager sees only their own tree, even by typing addresses', async ({ page }) => {
  const { people } = company();
  await signIn(page, people.manager.email);
  await welcome(page);

  await page.goto('/employees');
  for (const own of [people.manager, people.report, people.subManager, people.indirect]) {
    await expect(page.getByRole('link', { name: own.name, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('link', { name: people.peerReport.name, exact: true })).toHaveCount(0);

  // Typing a peer's address: "not found", the same as a person who does not exist.
  await page.goto(`/employees/${people.peerReport.employeeId}`);
  await expect(page.getByRole('heading', { name: 'Employee not found' })).toBeVisible();
  expect((await api(page, 'GET', `/employees/${people.peerReport.employeeId}`)).status).toBe(404);
});

test('an Employee cannot assign a task to someone else, even with a forged request', async ({ page }) => {
  const { people } = company();
  await signIn(page, people.report.email);
  await welcome(page);

  await page.goto('/tasks/new');
  await expect(page.getByLabel('Assignee')).toBeDisabled(); // shows "(you)"
  const forged = await api(page, 'POST', '/tasks', { title: 'Sneaky', assigneeEmployeeId: people.indirect.employeeId });
  expect([400, 403]).toContain(forged.status);

  // Their own task is allowed; it waits for the manager chosen in "Assigned by" (D-119).
  const own = await api(page, 'POST', '/tasks', {
    title: 'My own task',
    assigneeEmployeeId: people.report.employeeId,
    approverEmployeeId: people.manager.employeeId,
  });
  expect(own.status).toBe(201);
  expect(own.body.data.status).toBe('PENDING_APPROVAL');
});

test("a Manager can assign within their tree but not to a peer's employee", async ({ page }) => {
  const { people } = company();
  await signIn(page, people.manager.email);
  await welcome(page);
  const ok = await api(page, 'POST', '/tasks', {
    title: 'For my indirect report',
    assigneeEmployeeId: people.indirect.employeeId,
  });
  expect(ok.status).toBe(201);
  const peer = await api(page, 'POST', '/tasks', {
    title: 'For a peer',
    assigneeEmployeeId: people.peerReport.employeeId,
  });
  expect([400, 403, 404]).toContain(peer.status);
});
