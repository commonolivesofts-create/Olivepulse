import { expect, test } from '@playwright/test';
import { company, expectAccessible, signIn, welcome } from '../support/helpers.js';

/**
 * Several assignees in a real browser (D-115 … D-118): a Manager gives one task to two people with a file; each gets
 * a task of their own with the file, linked by "Also assigned to"; an assignee sees only that the other copy exists.
 * The form and the task page are scanned for accessibility in both themes.
 */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const THEMES = ['light', 'dark'];

/** Adds `name` to the Assignees field: open, search, click; the list stays open for more. */
async function add(page, name) {
  const field = page.getByRole('combobox', { name: /^Assignees/ });
  if ((await field.getAttribute('aria-expanded')) !== 'true') await field.click();
  await page.getByRole('searchbox', { name: 'Search Assignees' }).fill(name);
  await page.getByRole('listbox', { name: 'Assignees' }).getByRole('option').filter({ hasText: name }).first().click();
}

test('a Manager gives one task to two people: two linked tasks, each with the file', async ({ page }) => {
  const { people } = company();
  await signIn(page, people.manager.email);
  await welcome(page);
  await page.goto('/tasks/new');
  const title = `Prepare the launch notes ${Date.now()}`;
  await page.getByLabel('Title', { exact: true }).fill(title);

  // Nobody is chosen at first: creating says so.
  await page.getByRole('button', { name: 'Create task' }).click();
  await expect(page.getByText('Choose who will do this task.')).toBeVisible();

  await add(page, people.report.name);
  await add(page, people.indirect.name);
  await page.keyboard.press('Escape');
  const chosen = page.getByRole('list', { name: 'Assignees: chosen' });
  await expect(chosen.getByRole('listitem')).toHaveText([people.report.name, people.indirect.name]);
  await expect(page.getByText('Each person gets their own copy of the task (2 tasks).')).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({ name: 'plan.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByText('plan.png')).toBeVisible();
  for (const theme of THEMES) {
    await page.emulateMedia({ colorScheme: theme });
    await expectAccessible(page, `new task for two people (${theme})`);
  }

  await page.getByRole('button', { name: 'Create task' }).click();
  await expect(page.getByText('2 tasks created, one for each person.')).toBeVisible();
  const also = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Also assigned to' }) });
  await expect(
    also.getByText('This task was also given to 1 other person. Each copy is a separate task.'),
  ).toBeVisible();
  await expect(also.getByText(people.indirect.name)).toBeVisible();
  await expect(page.getByRole('link', { name: 'plan.png' })).toBeVisible();
  for (const theme of THEMES) {
    await page.emulateMedia({ colorScheme: theme });
    await expectAccessible(page, `task with copies (${theme})`);
  }

  // The other copy: its own number and the same file, pointing back to the first.
  const firstUrl = page.url();
  await also.getByRole('link', { name: /^TSK-/ }).click();
  await expect(page).not.toHaveURL(firstUrl);
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'plan.png' })).toBeVisible();
  await expect(also.getByText(people.report.name)).toBeVisible();

  // The first assignee sees their own task: the other copy is counted, not named (D-117).
  await signIn(page, people.report.email);
  await welcome(page);
  await page.goto(new URL(firstUrl).pathname);
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
  await expect(also.getByText('You cannot open their task.')).toBeVisible();
  await expect(also.getByText(people.indirect.name)).toHaveCount(0);
});
