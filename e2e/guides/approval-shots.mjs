/**
 * Before/after pictures of approval for tasks created by Employees (D-119 … D-131), light and dark (local only):
 *   node guides/approval-shots.mjs before|after      (inside e2e/)
 * Builds the demo company on olivepulse_test, starts its own servers (4100 / 5199) and saves the pictures in
 * screenshots/approval/<before|after>/ (git-ignored). Never uses olivepulse_dev. Zara (Employee) creates a task for
 * herself; "after" she chooses Bilal (her manager) as "Assigned by", he sees it waiting and approves it; a second one
 * is rejected.
 */
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDemoCompany } from './demo-company.js';
import { createDemoWork } from './demo-work.mjs';
import { BASE, launchBrowser, openPage, signIn, startServers } from './lib.mjs';

const mode = process.argv[2];
if (!['before', 'after'].includes(mode)) throw new Error('Use: node guides/approval-shots.mjs before|after');
const after = mode === 'after';
const OUT = fileURLToPath(new URL(`../../screenshots/approval/${mode}/`, import.meta.url));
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
/** Zara creates a task for herself; after: with Bilal as "Assigned by". Returns its page path. */
async function zaraCreates(page, title) {
  await open(page, '/tasks/new');
  await page.getByLabel('Title', { exact: true }).fill(title);
  if (after) {
    await page.getByRole('combobox', { name: /^Assigned by/ }).click();
    await page.locator('input[type=search]:focus').fill('Bilal');
    await page.getByRole('listbox').getByRole('option').filter({ hasText: 'Bilal Qureshi' }).first().click();
  }
  return page;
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
    await zaraCreates(zara, `Prepare the pricing FAQ (${theme})`);
    await picture(zara, `1-employee-new-task-${theme}`);
    await zara.getByRole('button', { name: 'Create task' }).click();
    await zara
      .getByText(/created|sent/)
      .first()
      .waitFor();
    await zara.waitForLoadState('networkidle');
    await picture(zara, `2-employee-task-page-${theme}`);
    const taskPath = new URL(zara.url()).pathname;

    // A second one, rejected below.
    await zaraCreates(zara, `Redesign the whole website (${theme})`);
    await zara.getByRole('button', { name: 'Create task' }).click();
    await zara
      .getByText(/created|sent/)
      .first()
      .waitFor();
    const secondPath = new URL(zara.url()).pathname;

    const bilal = await openPage(browser, { theme });
    await signIn(bilal, people.bilal.email);
    await open(bilal, '/');
    await picture(bilal, `3-approver-home-${theme}`);
    await open(bilal, taskPath);
    await picture(bilal, `4-approver-task-page-${theme}`);
    if (after) {
      await bilal.getByRole('button', { name: 'Approve' }).click();
      await bilal.getByText('Task approved.').waitFor();
      await picture(bilal, `5-approved-${theme}`);
      await open(bilal, secondPath);
      await bilal.getByRole('button', { name: 'Reject' }).click();
      await bilal
        .getByRole('dialog')
        .getByLabel(/Reason/)
        .fill('Too big for one task: split it into pages first.');
      await picture(bilal, `6-reject-dialog-${theme}`);
      await bilal.getByRole('dialog').getByRole('button', { name: 'Reject' }).click();
      await bilal.getByText('Task rejected.').waitFor();
      await open(zara, secondPath);
      await picture(zara, `7-employee-rejected-${theme}`);
    }
    await open(bilal, '/reports/tasks');
    await picture(bilal, `8-task-report-${theme}`);
    await bilal.context().close();
    await zara.context().close();

    const amina = await openPage(browser, { theme });
    await signIn(amina, people.amina.email);
    await open(amina, '/admin/settings');
    await picture(amina, `9-settings-${theme}`);
    await amina.context().close();
  }
} finally {
  await browser.close();
  stop();
}
