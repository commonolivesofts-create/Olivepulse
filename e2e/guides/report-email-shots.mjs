/**
 * Before/after pictures of "Email report" (D-133 … D-141), light and dark (local only):
 *   node guides/report-email-shots.mjs before|after      (inside e2e/)
 * Builds the demo company on olivepulse_test, starts its own servers (4100 / 5199) and saves the pictures in
 * screenshots/report-email/<before|after>/ (git-ignored). Never uses olivepulse_dev. Bilal opens Task performance
 * filtered by a project; "after" he opens "Email report", then chooses "Other…". The Admin's Settings (with demo
 * recipients at example.com — no real addresses).
 */
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDemoCompany } from './demo-company.js';
import { createDemoWork } from './demo-work.mjs';
import { BASE, api, launchBrowser, openPage, signIn, startServers } from './lib.mjs';

const mode = process.argv[2];
if (!['before', 'after'].includes(mode)) throw new Error('Use: node guides/report-email-shots.mjs before|after');
const after = mode === 'after';
const OUT = fileURLToPath(new URL(`../../screenshots/report-email/${mode}/`, import.meta.url));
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
  const { projects } = await createDemoWork(browser, company);
  const { people } = company;
  if (after) {
    const admin = await openPage(browser);
    await signIn(admin, people.amina.email);
    await api(admin, 'PUT', '/admin/settings/reports', {
      emailRecipients: [
        { name: 'Amina Rahman', email: 'amina.rahman@example.com' },
        { name: 'Bilal Qureshi', email: 'bilal.qureshi@example.com' },
      ],
      allowedDomains: ['example.com'],
    });
    await admin.context().close();
  }
  for (const theme of ['light', 'dark']) {
    const bilal = await openPage(browser, { theme });
    await signIn(bilal, people.bilal.email);
    await open(bilal, `/reports/tasks?projectId=${projects.web.id}&when=any`);
    await picture(bilal, `1-task-report-${theme}`);
    if (after) {
      await bilal.getByRole('button', { name: 'Email report' }).click();
      const dialog = bilal.getByRole('dialog');
      await dialog.waitFor();
      await picture(bilal, `2-email-dialog-${theme}`);
      await dialog.getByLabel('Send to').selectOption('other');
      await dialog.getByLabel('Email address').fill('someone@example.com');
      await picture(bilal, `3-email-other-${theme}`);
      await dialog.getByRole('button', { name: 'Send' }).click();
      await bilal.getByText(/Report sent to/).waitFor();
      await picture(bilal, `4-sent-${theme}`);
    }
    await bilal.context().close();

    const amina = await openPage(browser, { theme });
    await signIn(amina, people.amina.email);
    await open(amina, '/admin/settings');
    await picture(amina, `5-settings-${theme}`);
    await amina.context().close();
  }
} finally {
  await browser.close();
  stop();
}
