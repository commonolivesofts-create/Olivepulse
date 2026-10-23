import { expect, test } from '@playwright/test';
import { api, company, signIn, welcome } from '../support/helpers.js';

/**
 * Master prompt acceptance 4 (AC-05, AC-06): tasks work without a project; linking one is optional; archiving a
 * project keeps the history and its tasks.
 */
test('a task without a project is created, approved, worked on and completed', async ({ page }) => {
  const { people } = company();
  await signIn(page, people.report.email);
  await welcome(page);

  // An Employee's own task waits for the manager chosen in "Assigned by" (D-119).
  const title = `Write the release notes ${Date.now()}`;
  await page.goto('/tasks/new');
  await page.getByLabel('Title').fill(title);
  await page.getByRole('combobox', { name: /^Assigned by/ }).click();
  await page.getByRole('searchbox', { name: 'Search Assigned by' }).fill(people.manager.name);
  await page.getByRole('option').filter({ hasText: people.manager.name }).first().click();
  await page.getByRole('button', { name: 'Create task' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText(`Waiting for approval from ${people.manager.name}`)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toHaveCount(0);
  const taskUrl = page.url();

  await signIn(page, people.manager.email);
  await welcome(page);
  await page.goto(taskUrl);
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('Task approved.')).toBeVisible();

  await signIn(page, people.report.email);
  await welcome(page);
  await page.goto(taskUrl);

  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByText('In progress').first()).toBeVisible();
  await page.getByRole('button', { name: 'Complete', exact: true }).click();
  await expect(page.getByText('Completed').first()).toBeVisible();
});

test('a project task appears in the project, and archiving keeps it', async ({ page }) => {
  const { people } = company();
  await signIn(page, people.admin.email);
  await welcome(page);
  const project = (await api(page, 'POST', '/projects', { name: `Launch ${Date.now()}` })).body.data;
  await api(page, 'POST', `/projects/${project.id}/members`, { employeeId: people.report.employeeId });
  const task = (
    await api(page, 'POST', '/tasks', {
      title: 'Landing page',
      projectId: project.id,
      assigneeEmployeeId: people.report.employeeId,
    })
  ).body.data;

  await page.goto(`/projects/${project.id}/tasks`);
  await expect(page.getByRole('link', { name: 'Landing page' })).toBeVisible();

  expect((await api(page, 'POST', `/projects/${project.id}/archive`, {})).status).toBe(200);
  await page.goto(`/projects/${project.id}`);
  await expect(page.getByText(/Archived/).first()).toBeVisible();
  // The task and its history stay.
  await page.goto(`/tasks/${task.id}`);
  await expect(page.getByRole('heading', { name: 'Landing page' })).toBeVisible();
  await expect(page.getByText(project.projectCode).first()).toBeVisible();
});

test('the Edit page opens and saves a change', async ({ page }) => {
  const { people } = company();
  await signIn(page, people.manager.email);
  await welcome(page);
  const task = (
    await api(page, 'POST', '/tasks', { title: `Edit me ${Date.now()}`, assigneeEmployeeId: people.report.employeeId })
  ).body.data;
  await page.goto(`/tasks/${task.id}/edit`);
  await expect(page.getByRole('heading', { name: 'Edit task', level: 1 })).toBeVisible();
  const title = page.getByLabel('Title', { exact: true });
  await expect(title).toHaveValue(task.title);
  await title.fill(`${task.title} (edited)`);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Task saved.')).toBeVisible();
  await expect(page.getByRole('heading', { name: `${task.title} (edited)`, level: 1 })).toBeVisible();
});
