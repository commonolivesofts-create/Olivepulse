// Developer aid (not part of the guides): builds the demo company, then writes the exact headings, buttons, links and
// field labels of each page for one role to e2e/.state/probe-<role>.json, so the guide text matches the screens.
// Usage (inside e2e/): node guides/probe.mjs employee
import { mkdirSync, writeFileSync } from 'node:fs';
import { createDemoCompany } from './demo-company.js';
import { createDemoWork } from './demo-work.mjs';
import { BASE, launchBrowser, openPage, signIn, startServers } from './lib.mjs';

const role = process.argv[2] ?? 'employee';
const company = await createDemoCompany();
const stop = await startServers();
const browser = await launchBrowser();
try {
  const work = await createDemoWork(browser, company);
  const who = { employee: 'zara', manager: 'bilal', admin: 'amina' }[role];
  const page = await openPage(browser);
  await signIn(page, company.people[who].email);
  const PAGES = {
    employee: [
      '/',
      '/daily-updates',
      '/daily-updates/today',
      `/daily-updates/day/${company.missingDay}`,
      `/daily-updates/day/${company.lateDay}`,
      '/daily-updates/history',
      '/tasks',
      '/tasks/mine',
      '/tasks/board',
      `/tasks/${work.tasks.pricing.id}`,
      `/tasks/${work.tasks.contact.id}`,
      '/tasks/new',
      '/projects',
      `/projects/${work.projects.web.id}`,
      '/notifications',
      '/me/profile',
      '/me/password',
      '/me/sessions',
      '/me/notifications',
      '/reports',
      '/reports/employees',
    ],
    manager: async () => {
      const z = company.people.zara.employeeId;
      const days = await page.evaluate(
        async (id) => (await fetch(`/api/v1/daily-reports/people/${id}/days`)).text(),
        z,
      );
      const reportId = days.match(/"report":\{"id":(\d+)/)?.[1];
      const t = work.tasks;
      const web = work.projects.web.id;
      return [
        '/',
        '/daily-updates/team',
        '/daily-updates/team/period',
        `/daily-updates/people/${z}`,
        `/daily-updates/${reportId}`,
        '/daily-updates/exceptions',
        '/tasks',
        '/tasks/team',
        `/tasks/${t.careers.id}`,
        `/tasks/${t.newsletter.id}`,
        `/tasks/${t.pricing.id}/edit`,
        '/tasks/new',
        `/projects/${web}`,
        `/projects/${web}/edit`,
        `/projects/${web}/tasks`,
        '/employees',
        `/employees/${z}`,
        '/employees/tree',
        '/reports',
        '/reports/employees',
        '/reports/tasks',
        '/reports/projects',
        '/reports/team-capacity',
        '/notifications',
      ];
    },
    admin: async () => {
      const z = company.people.zara.employeeId;
      const days = await page.evaluate(
        async (id) => (await fetch(`/api/v1/daily-reports/people/${id}/days`)).text(),
        z,
      );
      const reportId = days.match(/"report":\{"id":(\d+)/)?.[1];
      return [
        '/',
        '/admin/settings',
        '/admin/work-calendar',
        '/admin/notifications/rules',
        '/admin/email',
        '/admin/notifications/deliveries',
        '/employees',
        '/employees/new',
        `/employees/${z}`,
        `/employees/${z}/edit`,
        '/admin/permissions',
        '/daily-updates/exceptions',
        `/daily-updates/${reportId}`,
        `/daily-updates/${reportId}/correct`,
        '/admin/finished-days',
        '/projects',
        '/projects/new',
        '/reports/activity',
        '/admin/audit',
        '/admin/sessions',
        '/system/status',
        '/me/two-step',
      ];
    },
  }[role];
  const urls = typeof PAGES === 'function' ? await PAGES() : PAGES;
  const out = {};
  for (const url of urls) {
    await page.goto(`${BASE}${url}`);
    await page.waitForLoadState('networkidle');
    out[url] = await page.evaluate(() => {
      const text = (el) =>
        (el.getAttribute('aria-label') || el.innerText || el.value || '').trim().replace(/\s+/g, ' ');
      const main = document.querySelector('main') ?? document.body;
      const all = (sel, root = main) => [...root.querySelectorAll(sel)].map(text).filter(Boolean);
      return {
        headings: all('h1, h2, h3'),
        buttons: all('button'),
        links: all('a').slice(0, 40),
        labels: all('label, legend'),
        selects: [...main.querySelectorAll('select')].map((s) => ({
          label: s.labels?.[0]?.innerText ?? s.getAttribute('aria-label'),
          options: [...s.options].map((o) => o.text),
        })),
        tabs: all('[role=tablist] a, nav[aria-label] a', main),
        topbar: all('header button, header a', document),
        text: main.innerText.slice(0, 1500),
      };
    });
  }
  mkdirSync(new URL('../.state/', import.meta.url), { recursive: true });
  writeFileSync(
    new URL(`../.state/probe-${role}.json`, import.meta.url),
    JSON.stringify({ company, work, pages: out }, null, 2),
  );
  console.log(`wrote e2e/.state/probe-${role}.json (${urls.length} pages)`);
} finally {
  await browser.close();
  stop();
}
