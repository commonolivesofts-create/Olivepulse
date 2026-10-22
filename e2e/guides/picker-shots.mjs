/**
 * Before/after pictures of the person picker (D-113, D-114), in the light and the dark theme (local only):
 *   node guides/picker-shots.mjs before|after      (inside e2e/)
 * Builds the demo company on olivepulse_test, starts its own servers (4100 / 5199) and saves the pictures in
 * screenshots/picker/<before|after>/ (git-ignored). Never uses olivepulse_dev. "after" also opens the list and types,
 * so the pictures show the search inside the dropdown.
 */
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDemoCompany } from './demo-company.js';
import { createDemoWork } from './demo-work.mjs';
import { BASE, launchBrowser, openPage, signIn, startServers } from './lib.mjs';

const mode = process.argv[2];
if (!['before', 'after'].includes(mode)) throw new Error('Use: node guides/picker-shots.mjs before|after');
const OUT = fileURLToPath(new URL(`../../screenshots/picker/${mode}/`, import.meta.url));
mkdirSync(OUT, { recursive: true });

async function picture(page, name) {
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}${name}.png`, fullPage: true });
  console.log(`  ${mode}/${name}.png`);
}
async function open(page, url) {
  await page.goto(`${BASE}${url}`);
  await page.locator('main h1').first().waitFor();
  await page.waitForLoadState('networkidle');
}
/** In "after": open the picker named `label` and type `text` into its search box. */
async function openAndType(page, label, text) {
  if (mode !== 'after') return;
  await page.getByRole('combobox', { name: label }).click();
  await page.getByRole('searchbox', { name: `Search ${label}` }).fill(text);
}

const company = await createDemoCompany();
const stop = await startServers();
const browser = await launchBrowser();
try {
  const { tasks, projects } = await createDemoWork(browser, company);
  const { people } = company;
  for (const theme of ['light', 'dark']) {
    const page = await openPage(browser, { theme });
    await signIn(page, people.bilal.email);

    // 1. New task in a project Bilal leads: the assignee with its two groups.
    await open(page, `/tasks/new?projectId=${projects.web.id}`);
    await openAndType(page, 'Assignee', 'm');
    await picture(page, `1-new-task-assignee-${theme}`);

    // 2. Reassign a project task.
    await open(page, `/tasks/${tasks.contact.id}`);
    await page.getByRole('button', { name: 'Reassign' }).click();
    await page.getByRole('dialog').waitFor();
    await openAndType(page, 'New assignee', 'so');
    await picture(page, `2-reassign-${theme}`);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    // 3. Add a member.
    await open(page, `/projects/${projects.web.id}`);
    await page.getByRole('button', { name: 'Add member' }).click();
    await page.getByRole('dialog').waitFor();
    await openAndType(page, 'Person', 'h');
    await picture(page, `3-add-member-${theme}`);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    // 4. A new sub-project: choosing several Leads.
    await open(page, `/projects/${projects.web.id}/sub-projects/new`);
    await openAndType(page, 'Leads', 'e');
    await picture(page, `4-sub-project-leads-${theme}`);
    await page.context().close();
  }
} finally {
  await browser.close();
  stop();
}
