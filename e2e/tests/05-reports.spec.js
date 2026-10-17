import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { company, signIn, welcome } from '../support/helpers.js';

/**
 * Master prompt acceptance 7 (AC-12): role-scoped reports and CSV downloads show only authorized records, and
 * the download has exactly the rows of the screen.
 */
test("a Manager's report and its CSV show the same people — only their tree", async ({ page }) => {
  const { people } = company();
  await signIn(page, people.manager.email);
  await welcome(page);
  await page.goto('/reports/daily-compliance');
  await expect(page.locator('tbody tr').first()).toBeVisible();
  const total = Number((await page.getByText(/^1–\d+ of (\d+)$/).innerText()).match(/of (\d+)/)[1]);
  // The manager, report, subManager and indirect (plus anyone added under them by an earlier test).
  expect(total).toBeGreaterThanOrEqual(4);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download CSV' }).click(),
  ]);
  const csv = readFileSync(await download.path(), 'utf8');
  const lines = csv.trim().split('\r\n');
  expect(lines).toHaveLength(total + 1);
  for (const person of [people.manager, people.report, people.subManager, people.indirect])
    expect(csv).toContain(person.name);
  expect(csv).not.toContain(people.peerReport.name);
});

test('an Employee sees only their own row and cannot download', async ({ page }) => {
  const { people } = company();
  await signIn(page, people.indirect.email);
  await welcome(page);
  await page.goto('/reports/employees');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.locator('tbody tr').first()).toContainText(people.indirect.name);
  await expect(page.getByRole('button', { name: 'Download CSV' })).toHaveCount(0);
});
