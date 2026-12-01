import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { SERVER_DIR } from '../support/env.js';
import { api, company, expectAccessible, signIn, welcome, nativeSelect } from '../support/helpers.js';

/**
 * "Email report" in a real browser (D-133 … D-141): an Admin sets who can receive reports; the report is sent from
 * Task performance with a project filter; the attached CSV is exactly the downloaded one. The dialog and the
 * settings panel are scanned for accessibility in both themes. Emails go to server/.mail (never sent).
 */
const THEMES = ['light', 'dark'];
const RECIPIENT = { name: 'Report Reader', email: `report.reader.${Date.now()}@example.org` };

async function scan(page, name) {
  for (const theme of THEMES) {
    await page.emulateMedia({ colorScheme: theme });
    await expectAccessible(page, `${name} (${theme})`);
  }
}

/** The CSV attached to the newest email for `address`, decoded (base64 in the saved .eml). */
function attachedCsv(address) {
  const dir = path.join(SERVER_DIR, '.mail');
  const file = readdirSync(dir)
    .filter((f) => f.includes(address))
    .map((f) => path.join(dir, f))
    .sort((a, b) => statSync(a).mtimeMs - statSync(b).mtimeMs)
    .at(-1);
  const raw = readFileSync(file, 'utf8');
  const part = raw.split(/\r?\n--/).find((p) => /Content-Disposition: attachment/i.test(p));
  const body = part
    .split(/\r?\n\r?\n/)
    .slice(1)
    .join('')
    .replace(/\s+/g, '');
  return { raw, csv: Buffer.from(body, 'base64').toString('utf8') };
}

test('an Admin lists who can receive reports; a report goes out as exactly the downloaded CSV', async ({ page }) => {
  const { people } = company();
  await signIn(page, people.admin.email);
  await welcome(page);
  const project = (await api(page, 'POST', '/projects', { name: `Barkat Capital ${Date.now()}` })).body.data;
  await api(page, 'POST', `/projects/${project.id}/members`, { employeeId: people.report.employeeId });
  await api(page, 'POST', '/tasks', {
    title: 'Prepare the pitch',
    projectId: project.id,
    assigneeEmployeeId: people.report.employeeId,
  });

  // Settings → Reports: add one person.
  await page.goto('/admin/settings');
  const panel = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Reports' }) });
  try {
    await panel.getByRole('button', { name: 'Add a person' }).click();
    await panel.getByLabel('Name 1').fill(RECIPIENT.name);
    await panel.getByLabel('Email 1').fill(RECIPIENT.email);
    await panel.getByLabel('Domains allowed for “Other…”').fill('olivesofts.com, example.org');
    await scan(page, 'settings with report recipients');
    await panel.getByRole('button', { name: 'Save report settings' }).click();
    await expect(panel.getByText('Report settings saved.')).toBeVisible();

    // Task performance, filtered by the project: send it to the listed person.
    const query = `projectId=${project.id}&when=any`;
    await page.goto(`/reports/tasks?${query}`);
    await page.getByRole('button', { name: 'Email report' }).click();
    const dialog = page.getByRole('dialog', { name: 'Send this report by email' });
    await expect(dialog.getByText('They will see the same rows you see')).toBeVisible();
    await scan(page, 'email report dialog');

    // "Other…" outside the allowed domains is refused.
    await nativeSelect(dialog.getByLabel('Send to')).selectOption('other', { force: true });
    await dialog.getByLabel('Email address').fill('someone@gmail.com');
    await dialog.getByRole('button', { name: 'Send' }).click();
    await expect(dialog.getByText('Use an address ending in @olivesofts.com or @example.org.')).toBeVisible();

    await nativeSelect(dialog.getByLabel('Send to')).selectOption(RECIPIENT.email, { force: true });
    await dialog.getByRole('button', { name: 'Send' }).click();
    await expect(
      page.getByText(`Report sent to ${RECIPIENT.name} (${RECIPIENT.email}): Task performance, 1 row.`),
    ).toBeVisible();
    await expect(dialog).toHaveCount(0);

    const { raw, csv } = attachedCsv(RECIPIENT.email);
    expect(raw).toMatch(/Subject: OlivePulse: Task performance report/);
    const downloaded = await page.request.get(`/api/v1/reports/tasks?${query}&format=csv`);
    expect(csv).toBe(await downloaded.text());
    expect(csv).toContain('Prepare the pitch');
  } finally {
    // Back to the start for other runs: an empty list and the company domain.
    await api(page, 'PUT', '/admin/settings/reports', { emailRecipients: [], allowedDomains: ['olivesofts.com'] });
  }
});
