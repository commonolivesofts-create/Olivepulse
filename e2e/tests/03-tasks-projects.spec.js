import { expect, test } from '@playwright/test';
import { api, company, signIn, welcome } from '../support/helpers.js';

/**
 * Master prompt acceptance 4 (AC-05, AC-06): tasks work without a project; linking one is optional; archiving a
 * project keeps the history and its tasks.
 */
test('a task without a project is created, worked on and completed', async ({ page }) => {
  const { people } = company();
  await signIn(page, people.report.email);
  await welcome(page);

  await page.goto('/tasks/new');
  await page.getByLabel('Title').fill('Write the release notes');
  await page.getByRole('button', { name: 'Create task' }).click();
  await expect(page.getByRole('heading', { name: 'Write the release notes' })).toBeVisible();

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
