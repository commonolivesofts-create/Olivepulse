/**
 * Before/after pictures of several assignees (D-115 … D-118), in the light and the dark theme (local only):
 *   node guides/assignees-shots.mjs before|after      (inside e2e/)
 * Builds the demo company on olivepulse_test, starts its own servers (4100 / 5199) and saves the pictures in
 * screenshots/assignees/<before|after>/ (git-ignored). Never uses olivepulse_dev. "before" gives the task to one
 * person (all the old form allows); "after" to two people of his team (no project), then shows the task page and
 * Zara's own copy as Zara, who may not open Omar's.
 */
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDemoCompany } from './demo-company.js';
import { createDemoWork } from './demo-work.mjs';
import { BASE, launchBrowser, openPage, signIn, startServers } from './lib.mjs';

const mode = process.argv[2];
if (!['before', 'after'].includes(mode)) throw new Error('Use: node guides/assignees-shots.mjs before|after');
const OUT = fileURLToPath(new URL(`../../screenshots/assignees/${mode}/`, import.meta.url));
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
/** Chooses `name` in the assignee field (one person before, one or more after). */
async function choose(page, name) {
  const field = page.getByRole('combobox', { name: /^Assignee/ });
  if ((await field.getAttribute('aria-expanded')) !== 'true') await field.click();
  await page.locator('input[type=search]:focus').fill(name);
  await page.getByRole('listbox').getByRole('option').filter({ hasText: name }).first().click();
}

const company = await createDemoCompany();
const stop = await startServers();
const browser = await launchBrowser();
try {
  await createDemoWork(browser, company);
  const { people } = company;
  for (const theme of ['light', 'dark']) {
    const page = await openPage(browser, { theme });
    await signIn(page, people.bilal.email);

    // 1. The New task form with the people chosen.
    await open(page, '/tasks/new');
    await page.getByLabel('Title', { exact: true }).fill(`Check the pricing page on phones (${theme})`);
    if (mode === 'after') {
      await choose(page, 'Zara Khan');
      await choose(page, 'Omar Farooq');
      await page.keyboard.press('Escape');
    } else {
      await choose(page, 'Zara Khan');
    }
    await picture(page, `1-new-task-${theme}`);

    // 2. The task page after creating it.
    await page.getByRole('button', { name: 'Create task' }).click();
    await page
      .getByText(/created/)
      .first()
      .waitFor();
    await page.waitForLoadState('networkidle');
    await picture(page, `2-task-page-${theme}`);

    // 3. Zara's copy, as Zara (before: the one task, which is hers).
    let url = new URL(page.url()).pathname;
    if (mode === 'after') {
      const also = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Also assigned to' }) });
      const zara = also.getByRole('listitem').filter({ hasText: 'Zara Khan' }).getByRole('link');
      if ((await zara.count()) > 0) url = await zara.getAttribute('href');
    }
    await signIn(page, people.zara.email);
    await open(page, url);
    await picture(page, `3-as-assignee-${theme}`);
    await page.context().close();
  }
} finally {
  await browser.close();
  stop();
}
