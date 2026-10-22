/**
 * Before/after pictures for the Lead, sub-project and attachment features (local only, not part of the guides):
 *   node guides/feature-shots.mjs before|after      (inside e2e/)
 * Builds the demo company on olivepulse_test, starts its own servers (4100 / 5199) and saves the pictures in
 * screenshots/features/<before|after>/ (git-ignored). Never uses olivepulse_dev. "after" also uses the new features
 * through the screens (choosing people, uploading files), so it doubles as a check that they work in a browser.
 */
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDemoCompany } from './demo-company.js';
import { createDemoWork } from './demo-work.mjs';
import { BASE, api, launchBrowser, openPage, signIn, startServers } from './lib.mjs';

const mode = process.argv[2];
if (!['before', 'after'].includes(mode)) throw new Error('Use: node guides/feature-shots.mjs before|after');
const OUT = fileURLToPath(new URL(`../../screenshots/features/${mode}/`, import.meta.url));
mkdirSync(OUT, { recursive: true });

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');
const files = {
  mockup: { name: 'pricing-mockup.png', mimeType: 'image/png', buffer: PNG },
  brief: { name: 'pricing-brief.pdf', mimeType: 'application/pdf', buffer: PDF },
  notes: { name: 'meeting-notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Agreed: three plans.\n') },
};

async function picture(page, name) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}${name}.png`, fullPage: true });
  console.log(`  ${mode}/${name}.png`);
}

async function open(page, url) {
  await page.goto(`${BASE}${url}`);
  await page.locator('main h1').first().waitFor();
  await page.waitForLoadState('networkidle');
}

/** Picks the option whose text contains `text` in a select (waits for the list to load). */
async function choose(select, text) {
  if ((await select.evaluate((el) => el.tagName)) !== 'SELECT') {
    // A SearchSelect (D-113): open it, type into the search box inside the list, click the option.
    if ((await select.getAttribute('aria-expanded')) !== 'true') await select.click();
    const list = select.page().locator(`[id="${await select.getAttribute('aria-controls')}"]`);
    await select.page().locator('input[type=search]:focus').fill(text);
    const several = (await list.getAttribute('aria-multiselectable')) === 'true';
    await list.getByRole('option').filter({ hasText: text }).first().click();
    if (several) await select.page().keyboard.press('Escape'); // a single choice closes the list itself
    return;
  }
  await select.locator('option', { hasText: text }).first().waitFor({ state: 'attached' });
  const value = await select.locator('option', { hasText: text }).first().getAttribute('value');
  await select.selectOption(value);
}

const company = await createDemoCompany();
const stop = await startServers();
const browser = await launchBrowser();
try {
  const { tasks, projects } = await createDemoWork(browser, company);
  const { people } = company;
  const page = await openPage(browser);
  const fail = (what) => {
    throw new Error(`Check failed: ${what}`);
  };

  if (mode === 'before') {
    await signIn(page, people.bilal.email);
    await open(page, `/tasks/new?projectId=${projects.web.id}`);
    await picture(page, '1-new-task-in-project');
    await signIn(page, people.amina.email);
    await open(page, `/projects/${projects.web.id}`);
    await picture(page, '2-project-detail');
    await signIn(page, people.zara.email);
    await open(page, `/tasks/${tasks.pricing.id}`);
    await picture(page, '3-task-detail');
    await open(page, '/daily-updates/today');
    await picture(page, '4-daily-update-form');
  } else {
    // ---- Feature 1: Bilal leads "Website relaunch" and gives a task to Mei, from Hina's team, outside the project.
    await signIn(page, people.bilal.email);
    await open(page, `/tasks/new?projectId=${projects.web.id}`);
    await page.getByLabel('Title', { exact: true }).fill('Draw the pricing page icons');
    const assignee = page.getByRole('combobox', { name: /^Assignee/ });
    await choose(assignee, 'Mei Lin');
    if (!(await page.getByText('This person will be added to the project as a member.').isVisible())) {
      fail('the "will be added" hint');
    }
    await page.locator('input[type=file]').setInputFiles([files.mockup, files.brief]);
    await page.getByText('pricing-brief.pdf').waitFor();
    await picture(page, '1-new-task-in-project');
    await page.getByRole('button', { name: 'Create task' }).click();
    await page.getByText(/was added to the project/).waitFor();
    await page.getByRole('link', { name: 'pricing-mockup.png' }).waitFor();
    await picture(page, '5-task-created-by-lead');

    // ---- Feature 2: Bilal creates a sub-project led by Daniel and Mei.
    await open(page, `/projects/${projects.web.id}/sub-projects/new`);
    await page.getByLabel('Name', { exact: true }).fill('Pricing page');
    const addLead = page.getByRole('combobox', { name: /^Leads/ });
    await choose(addLead, 'Daniel Brooks');
    await choose(addLead, 'Mei Lin');
    await picture(page, '6-new-sub-project');
    await page.getByRole('button', { name: 'Create sub-project' }).click();
    await page.getByText('Sub-project created.').waitFor();
    await picture(page, '7-sub-project');

    // ---- The project as the Admin: sub-projects panel; only an Admin chooses Leads.
    await signIn(page, people.amina.email);
    await open(page, `/projects/${projects.web.id}`);
    await page.getByRole('heading', { name: 'Sub-projects' }).waitFor();
    await picture(page, '2-project-detail');

    // ---- Feature 3: Zara attaches files on her task and on today's update.
    await signIn(page, people.zara.email);
    await open(page, `/tasks/${tasks.pricing.id}`);
    await page.locator('input[type=file]').setInputFiles(files.mockup);
    await page.getByRole('link', { name: 'pricing-mockup.png' }).waitFor();
    await picture(page, '3-task-detail');
    const download = await (
      await page.request.get(BASE + (await page.getByRole('link', { name: 'pricing-mockup.png' }).getAttribute('href')))
    ).body();
    if (!download.equals(PNG)) fail('the downloaded file is the uploaded one');

    await open(page, '/daily-updates/today');
    await page.locator('input[type=file]').setInputFiles(files.notes);
    await page
      .getByRole('link', { name: 'meeting-notes.txt' })
      .waitFor({ timeout: 8000 })
      .catch(async () => {
        await page.screenshot({ path: `${OUT}debug-daily.png`, fullPage: true });
        console.log('ALERTS:', await page.locator('[role=alert],[role=status]').allInnerTexts());
        throw new Error('daily upload');
      });
    await picture(page, '4-daily-update-form');

    // ---- Bilal reassigns a project task: the grouped list, and he sees Zara's submitted report with its file.
    await signIn(page, people.bilal.email);
    await open(page, `/tasks/${tasks.contact.id}`);
    await page.getByRole('button', { name: 'Reassign' }).click();
    await choose(page.getByRole('combobox', { name: /^New assignee/ }), 'Sofia Rossi');
    await picture(page, '8-reassign-grouped');
    await page.keyboard.press('Escape');

    await signIn(page, people.zara.email);
    const today = await api(page, 'GET', '/daily-reports/days/today');
    await api(page, 'POST', `/daily-reports/days/${today.date}/submit`, {
      entries: [{ workType: 'MEETING', description: 'Pricing page review', minutesSpent: 45 }],
      updatedAt: today.report.updatedAt,
    });
    await signIn(page, people.bilal.email);
    await open(page, `/daily-updates/${today.report.id}`);
    await page.getByRole('link', { name: 'meeting-notes.txt' }).waitFor();
    await picture(page, '9-report-with-file-manager-view');
  }
} finally {
  await browser.close();
  stop();
}
