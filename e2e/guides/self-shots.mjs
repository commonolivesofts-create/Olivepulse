/**
 * Before/after pictures of "Assigned by: Self" (D-132), light and dark (local only):
 *   node guides/self-shots.mjs before|after      (inside e2e/)
 * Builds the demo company on olivepulse_test, starts its own servers (4100 / 5199) and saves the pictures in
 * screenshots/self/<before|after>/ (git-ignored). Never uses olivepulse_dev. Zara (Employee) opens New task as it
 * first appears, and with the list of "Assigned by" open; then a task waiting for approval in the edit form; the
 * Admin's Settings.
 */
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDemoCompany } from './demo-company.js';
import { createDemoWork } from './demo-work.mjs';
import { BASE, api, launchBrowser, openPage, signIn, startServers } from './lib.mjs';

const mode = process.argv[2];
if (!['before', 'after'].includes(mode)) throw new Error('Use: node guides/self-shots.mjs before|after');
const OUT = fileURLToPath(new URL(`../../screenshots/self/${mode}/`, import.meta.url));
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

const company = await createDemoCompany();
const stop = await startServers();
const browser = await launchBrowser();
try {
  await createDemoWork(browser, company);
  const { people } = company;
  for (const theme of ['light', 'dark']) {
    const zara = await openPage(browser, { theme });
    await signIn(zara, people.zara.email);
    await open(zara, '/tasks/new');
    await zara.getByLabel('Title', { exact: true }).fill(`Tidy the icon set (${theme})`);
    await picture(zara, `1-new-task-${theme}`);
    await zara.getByRole('combobox', { name: /^Assigned by/ }).click();
    await picture(zara, `2-assigned-by-open-${theme}`);
    await zara.keyboard.press('Escape');

    // A task waiting for approval: its edit form.
    const waiting = await api(zara, 'POST', '/tasks', {
      title: `Waiting task (${theme})`,
      approverEmployeeId: people.bilal.employeeId,
    });
    await open(zara, `/tasks/${waiting.id}/edit`);
    await zara.getByRole('combobox', { name: /^Assigned by/ }).click();
    await picture(zara, `3-edit-waiting-${theme}`);
    await zara.context().close();

    const amina = await openPage(browser, { theme });
    await signIn(amina, people.amina.email);
    await open(amina, '/admin/settings');
    await picture(amina, `4-settings-${theme}`);
    await amina.context().close();
  }
} finally {
  await browser.close();
  stop();
}
