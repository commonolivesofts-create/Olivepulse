import { expect, test } from '@playwright/test';
import { api, company, expectAccessible, signIn, welcome } from '../support/helpers.js';

/**
 * Cards / Table switch on the task lists (Stage 5G part 4): the same tasks as cards, the choice remembered after
 * a reload, and the cards view scanned for accessibility in both themes.
 */
test('tasks can be shown as cards, and the choice is remembered', async ({ page }) => {
  const { people } = company();
  await signIn(page, people.admin.email);
  await welcome(page);
  const task = (
    await api(page, 'POST', '/tasks', {
      title: `Card view ${Date.now()}`,
      assigneeEmployeeId: people.report.employeeId,
    })
  ).body.data;

  await page.goto('/tasks');
  const cards = page.getByRole('button', { name: 'Cards' });
  await expect(page.getByRole('button', { name: 'Table' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('table')).toBeVisible();

  await cards.click();
  await expect(cards).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(page.getByRole('link', { name: task.title })).toHaveAttribute('href', `/tasks/${task.id}`);

  await page.reload();
  await expect(page.getByRole('button', { name: 'Cards' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('link', { name: task.title })).toBeVisible();

  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: theme });
    await expectAccessible(page, `task cards (${theme})`);
  }

  await page.getByRole('link', { name: task.title }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${task.id}$`));
});
