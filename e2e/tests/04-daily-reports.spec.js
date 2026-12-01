import { expect, test } from '@playwright/test';
import { api, company, signIn, welcome, workerOnce, nativeSelect } from '../support/helpers.js';

/**
 * Master prompt acceptance 5 and 6 (AC-09, AC-10): a required employee without a daily update gets ONE missing
 * reminder from the worker, also when it runs twice; someone exempt gets none. A submitted update shows up
 * for the manager. Uses its own people (dailyMissing, dailyExempt, dailySubmitter), who have no task activity.
 */
test('the missing-update reminder comes once, and not for someone exempt', async ({ page }) => {
  const { people } = company();
  await signIn(page, people.admin.email);
  await welcome(page);
  // A deadline is needed for reminders (D-2): 09:00 with no grace. dailyExempt is made exempt.
  expect(
    (await api(page, 'PUT', '/admin/settings/reporting-policy', { cutoffTime: '09:00', graceMinutes: 0 })).status,
  ).toBe(200);
  await api(page, 'PATCH', `/employees/${people.dailyExempt.employeeId}/reports-policy`, {
    dailyRequirementOverride: 'EXEMPT',
  });

  // Pretend it is 10:00 today (UTC): the deadline has passed. Two rounds, as if the worker ran twice.
  const tenToday = `${new Date().toISOString().slice(0, 10)}T10:00:00Z`;
  workerOnce(tenToday);
  workerOnce(tenToday);

  const reminders = async (person) => {
    await signIn(page, person.email);
    await welcome(page);
    const res = await api(page, 'GET', '/notifications/mine?limit=50');
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const list = res.body.data;
    return list.filter((n) => n.eventCode === 'DAILY_REPORT_MISSING');
  };
  // One reminder per missing day (the worker also catches up on the last few days), never two for the same day.
  const links = (await reminders(people.dailyMissing)).map((n) => n.link);
  expect(new Set(links).size).toBe(links.length);
  expect(links.filter((link) => link.endsWith(tenToday.slice(0, 10)))).toHaveLength(1);
  expect(await reminders(people.dailyExempt)).toHaveLength(0);
});

test("a submitted daily update shows in the manager's team monitor", async ({ page }) => {
  const { people } = company();
  await signIn(page, people.dailySubmitter.email);
  await welcome(page);
  await page.goto('/daily-updates/today');
  await expect(page.getByRole('button', { name: 'Submit report' })).toBeVisible();
  if ((await page.getByLabel('What did you do?').count()) === 0) {
    await page.getByRole('button', { name: 'Add entry' }).click();
  }
  // A new entry starts as a task entry; a meeting needs no task.
  await nativeSelect(page.getByLabel('Type').first()).selectOption('MEETING', { force: true });
  await page.getByLabel('What did you do?').first().fill('Prepared the demo');
  await page.getByRole('button', { name: 'Submit report' }).click();
  await expect(page.getByText(/Report submitted/)).toBeVisible();

  await signIn(page, people.manager.email);
  await welcome(page);
  await page.goto('/daily-updates/team');
  const row = page.locator('tbody tr', { hasText: people.dailySubmitter.name });
  await expect(row.getByText(/Submitted/)).toBeVisible();
});
