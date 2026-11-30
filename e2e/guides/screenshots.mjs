/**
 * Retakes every picture of the user guides (docs/user-guide/images/…): npm run docs:screenshots (inside e2e/).
 * It empties olivepulse_test, builds the made-up company (demo-company.js, demo-work.mjs), starts its own servers on
 * ports 4100 / 5199 and photographs the real screens — light theme on a desktop, plus phone pictures where the phone
 * looks different. Never uses olivepulse_dev. Optional: a guide name to retake only that one (employee, manager, admin).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { PASSWORD, SERVER_DIR } from '../support/env.js';
import { createDemoCompany, grantToRole } from './demo-company.js';
import { createDemoWork } from './demo-work.mjs';
import { BASE, api, launchBrowser, mark, openPage, shot, signIn, startServers } from './lib.mjs';

// Small made-up files for the attachment pictures (Stage 6).
const FILES = {
  mockup: {
    name: 'pricing-mockup.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    ),
  },
  notes: { name: 'design-review-notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Agreed: three plans.\n') },
};
/** The section (Panel) with this heading, to photograph just that part of a page. */
const panel = (page, heading) =>
  page.locator('section', { has: page.getByRole('heading', { name: heading, exact: true }) });
// Zara's report of today, with a file, for the Admin's "remove a file" picture.
let zaraTodayReportId = null;

const only = process.argv[2];

/** Picks the option of a <select> whose text contains `text` (waits up to 5 s: some lists load a moment later). */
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
  let label;
  for (let i = 0; i < 50 && !label; i += 1) {
    label = await select.evaluate((el, wanted) => [...el.options].find((o) => o.text.includes(wanted))?.text, text);
    if (!label) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!label) throw new Error(`No option "${text}"`);
  await select.selectOption({ label });
}

/** The newest email saved for an address (the test servers save emails as files instead of sending them). */
function latestEmailHtml(address) {
  const dir = path.join(SERVER_DIR, '.mail');
  const file = readdirSync(dir)
    .filter((f) => f.includes(address))
    .map((f) => path.join(dir, f))
    .sort((a, b) => statSync(a).mtimeMs - statSync(b).mtimeMs)
    .at(-1);
  const raw = readFileSync(file, 'utf8')
    .replace(/=\r?\n/g, '')
    .replace(/=3D/g, '=');
  const link = raw.match(/http:\/\/localhost:\d+\/activate\?token=[A-Za-z0-9_-]+/)[0];
  const html = raw.match(/<html[\s\S]*<\/html>/i)?.[0] ?? `<pre>${raw}</pre>`;
  return { link, html };
}

/**
 * The parts that are the same in every guide (each guide stands alone, so each gets its own pictures):
 * the invitation email, activating, signing in, a forgotten password, the top bar, search, the theme, the account
 * menu and the phone menu. `who` is the guide's person; `newcomer` is invited for the activation pictures.
 * @returns {{ page, phone }} signed-in desktop and phone windows for the rest of the guide
 */
async function basics(browser, G, people, who, newcomer) {
  const email = people[who].email;
  // ---------- Getting started: the invitation email, activating, signing in, forgotten password ----------
  const admin = await openPage(browser);
  await signIn(admin, people.amina.email);
  await admin.goto(`${BASE}/employees/new`);
  await admin.getByLabel('First name').fill(newcomer.first);
  await admin.getByLabel('Last name').fill(newcomer.last);
  await admin.getByLabel('Work email').fill(newcomer.email);
  await choose(admin.getByLabel('Reporting manager'), 'Bilal Qureshi');
  await admin.getByRole('button', { name: 'Create and send invitation' }).click();
  await admin.getByRole('heading', { name: `${newcomer.first} ${newcomer.last}` }).waitFor();
  await admin.context().close();

  const { link, html } = latestEmailHtml(newcomer.email);
  const mail = await openPage(browser);
  // The email as it looks in a mail program; the personal link itself is never shown.
  const personalLink = /http:\/\/localhost:\d+\/activate\?token=[A-Za-z0-9_-]+/g;
  await mail.setContent(
    html.replace(/href="[^"]*activate\?token=[^"]*"/g, 'href="#"').replace(personalLink, '(your personal link)'),
  );
  await mark(mail, [mail.getByRole('link', { name: /Activate|Set your password|Choose/i }).first()]);
  await shot(mail, G, 'invitation-email', { clip: mail.locator('body > *').first() });
  await mail.context().close();

  const fresh = await openPage(browser);
  await fresh.goto(link);
  await fresh.getByLabel('New password').fill('Example-Passphrase-2026');
  await fresh.getByLabel('Confirm password').fill('Example-Passphrase-2026');
  await mark(fresh, [
    fresh.getByLabel('New password'),
    fresh.getByLabel('Confirm password'),
    fresh.getByRole('button', { name: 'Activate account' }),
  ]);
  await shot(fresh, G, 'activate-account');
  await fresh.getByRole('button', { name: 'Activate account' }).click();
  await fresh.getByText('Your password is set').waitFor();
  await shot(fresh, G, 'account-activated');

  await fresh.goto(`${BASE}/login`);
  await fresh.getByLabel('Email').fill(email);
  await fresh.getByLabel('Password', { exact: true }).fill('Example-Passphrase-2026');
  await mark(fresh, [
    fresh.getByLabel('Email'),
    fresh.getByLabel('Password', { exact: true }),
    fresh.getByRole('button', { name: 'Sign in' }),
    fresh.getByRole('link', { name: 'Forgot your password?' }),
  ]);
  await shot(fresh, G, 'sign-in');
  await fresh.getByRole('link', { name: 'Forgot your password?' }).click();
  await fresh.getByLabel('Email').fill(email);
  await mark(fresh, [
    fresh.getByLabel('Email'),
    fresh
      .getByRole('button')
      .filter({ hasText: /link|Send/i })
      .first(),
  ]);
  await shot(fresh, G, 'forgot-password');
  await fresh.context().close();

  // ---------- Finding your way ----------
  const page = await openPage(browser);
  await signIn(page, email);
  await shot(page, G, 'home');
  // Grove shell (Stage 16B): the module rail, the sub-menu ("Main") and the header. The picture keeps its old name
  // (top-bar) so the guides' image links stay the same; the guides call it "the rail, the menu and the header".
  const rail = page.getByRole('navigation', { name: 'Modules' }).first();
  await mark(
    page,
    [
      rail.getByRole('link', { name: 'OlivePulse home' }),
      rail.getByRole('list'),
      page.getByRole('navigation', { name: 'Main' }).getByRole('list').first(),
      page.getByRole('button', { name: /^Search/ }),
      page.getByRole('button', { name: /Switch to (dark|light) theme/ }),
      page.getByRole('link', { name: /^Notifications/ }),
      page.getByRole('button', { name: /account menu for/ }),
    ],
    { badge: 'below' },
  );
  await shot(page, G, 'top-bar');
  await rail.getByRole('link', { name: 'Work', exact: true }).click();
  await page.waitForLoadState('networkidle');
  await shot(page, G, 'work-menu', { clip: page.getByRole('navigation', { name: 'Main' }), pad: 0, maxHeight: 420 });
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: 'Search pages' }).fill('daily');
  await shot(page, G, 'search');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /account menu for/ }).click();
  await shot(page, G, 'account-menu');
  await page.keyboard.press('Escape');
  const dark = await openPage(browser, { theme: 'dark' });
  await signIn(dark, email);
  await mark(dark, [dark.getByRole('button', { name: /Switch to light theme/ })]);
  await shot(dark, G, 'dark-theme');
  await dark.context().close();

  const phone = await openPage(browser, { view: 'phone' });
  await signIn(phone, email);
  await mark(phone, [phone.getByRole('button', { name: 'Open menu' })]);
  await shot(phone, G, 'phone-home');
  await phone.getByRole('button', { name: 'Open menu' }).click();
  await shot(phone, G, 'phone-menu');
  await phone.keyboard.press('Escape');
  return { page, phone };
}

// ======================================================================================================== Employee
async function employeeGuide(browser, { people, missingDay }, { tasks, projects }) {
  const G = 'employee';
  console.log('Employee guide');

  const { page, phone } = await basics(browser, G, people, 'zara', {
    first: 'Noah',
    last: 'Becker',
    email: 'noah.becker@example.com',
  });

  // ---------- Daily updates ----------
  await page.goto(`${BASE}/daily-updates/today`);
  await page.getByRole('button', { name: 'Submit report' }).waitFor();
  const entry = (n) => ({
    type: page.getByLabel('Type').nth(n),
    task: page.getByLabel('Task', { exact: true }).nth(n),
    what: page.getByLabel('What did you do?').nth(n),
    minutes: page.getByLabel('Time spent in minutes (optional)').nth(n),
  });
  await mark(page, [entry(0).type, entry(0).task, entry(0).what, entry(0).minutes]);
  await shot(page, G, 'daily-today', { fullPage: true });
  await choose(entry(0).task, 'Build the new pricing page');
  await entry(0).what.fill('Built the yearly prices and the questions section of the pricing page');
  await entry(0).minutes.fill('300');
  await page.getByRole('button', { name: 'Add entry' }).click();
  await entry(1).type.selectOption('MEETING');
  await entry(1).what.fill('Daily stand-up with the web team');
  await entry(1).minutes.fill('15');
  await page.getByLabel('Plan for the next day (optional)').fill('Finish the pricing page and send it for review.');
  await mark(page, [
    page.getByRole('button', { name: 'Add entry' }),
    page.getByRole('button', { name: 'Save draft' }),
    page.getByRole('button', { name: 'Submit report' }),
  ]);
  await shot(page, G, 'daily-filled', { fullPage: true });
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByText(/saved/i).first().waitFor();
  await shot(page, G, 'daily-draft-saved');
  await page.getByRole('button', { name: 'Submit report' }).click();
  await page
    .getByText(/Report submitted/)
    .first()
    .waitFor();
  await mark(page, [page.getByText(/You can still change it until/).first()]);
  await shot(page, G, 'daily-submitted');

  await page.goto(`${BASE}/daily-updates/day/${missingDay}`);
  await page.getByRole('button', { name: 'Submit report' }).waitFor();
  await mark(page, [page.getByText(/Submitting now marks the report as late/)]);
  await shot(page, G, 'daily-missed-day');

  await page.goto(`${BASE}/daily-updates/history`);
  await page.waitForLoadState('networkidle');
  await mark(page, [
    page.getByRole('link', { name: 'Write report' }).first(),
    page.getByRole('link', { name: 'Open' }).first(),
  ]);
  await shot(page, G, 'daily-history', { fullPage: true });

  // ---------- Tasks ----------
  await page.goto(`${BASE}/tasks/mine`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Table' }).click();
  await mark(page, [
    page
      .getByRole('group')
      .filter({ has: page.getByRole('button', { name: 'Cards' }) })
      .first(),
  ]);
  await shot(page, G, 'tasks-table');
  await page.getByRole('button', { name: 'Cards' }).click();
  await shot(page, G, 'tasks-cards');
  await page.goto(`${BASE}/tasks/${tasks.pricing.id}`);
  await page.getByRole('button', { name: 'Send for review' }).waitFor();
  await mark(page, [
    page.getByRole('button', { name: 'Send for review' }),
    page.getByRole('button', { name: 'Mark blocked' }),
    page.getByRole('button', { name: 'Complete' }),
  ]);
  await shot(page, G, 'task-detail');
  await page.getByRole('button', { name: 'Mark blocked' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  await dialog.getByRole('textbox').first().fill('Waiting for the final prices from the sales team.');
  await shot(page, G, 'task-blocked-reason');
  await dialog.getByRole('button', { name: /Cancel/ }).click();
  await page.getByLabel('Add a comment').fill('The pricing page is ready for a first look on the staging website.');
  await mark(page, [page.getByLabel('Add a comment'), page.getByRole('button', { name: 'Post comment' })]);
  await shot(page, G, 'task-comment', { clip: page.getByLabel('Add a comment').locator('xpath=ancestor::section[1]') });
  await page.goto(`${BASE}/tasks/${tasks.contact.id}`);
  await mark(page, [page.getByRole('button', { name: 'Start' })]);
  await shot(page, G, 'task-start', {
    clip: page.getByRole('heading', { name: 'Status' }).locator('xpath=ancestor::section[1]'),
  });
  await page.goto(`${BASE}/tasks/board`);
  await page.waitForLoadState('networkidle');
  await shot(page, G, 'task-board');
  await page.goto(`${BASE}/tasks/new`);
  await page.getByLabel('Title').fill('Check the pricing page in all browsers');
  await mark(page, [page.getByLabel('Title'), page.getByRole('button', { name: 'Create task' })]);
  await shot(page, G, 'task-new', { fullPage: true });
  await phone.goto(`${BASE}/tasks/mine`);
  await phone.waitForLoadState('networkidle');
  await shot(phone, G, 'phone-tasks');

  // ---------- Projects, notifications, account ----------
  await page.goto(`${BASE}/projects`);
  await page.waitForLoadState('networkidle');
  await shot(page, G, 'projects');
  await page.goto(`${BASE}/projects/${projects.web.id}`);
  await page.waitForLoadState('networkidle');
  await shot(page, G, 'project-detail', { fullPage: true });
  await page.goto(`${BASE}/notifications`);
  await page.waitForLoadState('networkidle');
  await mark(page, [page.getByRole('button', { name: 'Mark all as read' })]);
  await shot(page, G, 'notifications');
  for (const [url, name] of [
    ['/me/notifications', 'email-choices'],
    ['/me/profile', 'profile'],
    ['/me/password', 'password'],
    ['/me/sessions', 'sessions'],
    ['/reports', 'reports-register'],
    ['/reports/employees', 'reports-work-summary'],
  ]) {
    await page.goto(`${BASE}${url}`);
    await page.waitForLoadState('networkidle');
    await shot(page, G, name, { fullPage: true });
  }

  // ---------- Files on a task and on the daily update (Stage 6) ----------
  await page.goto(`${BASE}/tasks/${tasks.pricing.id}`);
  await panel(page, 'Files').waitFor();
  await page.locator('input[type=file]').setInputFiles(FILES.mockup);
  await page.getByRole('link', { name: FILES.mockup.name }).waitFor();
  await mark(page, [
    page.getByRole('button', { name: 'Add files' }),
    page.getByRole('link', { name: FILES.mockup.name }),
  ]);
  await shot(page, G, 'task-files', { clip: panel(page, 'Files') });
  await page.goto(`${BASE}/daily-updates/today`);
  await panel(page, 'Files (optional)').waitFor();
  await page.locator('input[type=file]').setInputFiles(FILES.notes);
  await page.getByRole('link', { name: FILES.notes.name }).waitFor();
  await mark(page, [
    page.getByRole('button', { name: 'Add files' }),
    page.getByRole('link', { name: FILES.notes.name }),
  ]);
  await shot(page, G, 'daily-files', { clip: panel(page, 'Files (optional)') });
  zaraTodayReportId = (await api(page, 'GET', '/daily-reports/days/today')).report.id;

  // ---------- When you lead a project: an Admin makes Zara a Lead of "Mobile app onboarding" ----------
  const admin = await openPage(browser);
  await signIn(admin, people.amina.email);
  await api(admin, 'PATCH', `/projects/${projects.mobile.id}/members/${people.zara.employeeId}`, {
    memberRole: 'LEAD',
  });
  await admin.context().close();
  await page.goto(`${BASE}/tasks/new?projectId=${projects.mobile.id}`);
  await page.getByLabel('Title', { exact: true }).fill('Test the onboarding screens on a tablet');
  await choose(page.getByRole('combobox', { name: /^Assignee/ }), 'Daniel Brooks');
  await mark(page, [
    page.getByRole('combobox', { name: /^Assignee/ }),
    page.getByText('This person will be added to the project'),
  ]);
  await shot(page, G, 'lead-new-task', { clip: panel(page, 'Task') });

  await phone.context().close();
  await page.context().close();
}

// ========================================================================================================= Manager
async function managerGuide(browser, company, { tasks, projects }) {
  const G = 'manager';
  const { people } = company;
  const zara = people.zara.employeeId;
  console.log('Manager guide');
  const { page, phone } = await basics(browser, G, people, 'bilal', {
    first: 'Leah',
    last: 'Fischer',
    email: 'leah.fischer@example.com',
  });
  const open = async (url, target = page) => {
    await target.goto(`${BASE}${url}`);
    await target.waitForLoadState('networkidle');
  };

  // ---------- The home dashboard and the People menu ----------
  await open('/');
  await shot(page, G, 'home-dashboard', { fullPage: true });
  // Grove shell: open the module from the rail and picture its sub-menu.
  await page
    .getByRole('navigation', { name: 'Modules' })
    .first()
    .getByRole('link', { name: 'People', exact: true })
    .click();
  await page.waitForLoadState('networkidle');
  await shot(page, G, 'people-menu', { clip: page.getByRole('navigation', { name: 'Main' }), pad: 0, maxHeight: 420 });

  // ---------- His own daily update ----------
  await open('/daily-updates/today');
  await page.getByLabel('Type').first().selectOption('MEETING');
  await page.getByLabel('What did you do?').first().fill('Sprint planning with the web team');
  await page.getByLabel('Time spent in minutes (optional)').first().fill('60');
  await mark(page, [
    page.getByLabel('Type').first(),
    page.getByLabel('What did you do?').first(),
    page.getByLabel('Time spent in minutes (optional)').first(),
    page.getByRole('button', { name: 'Submit report' }),
  ]);
  await shot(page, G, 'daily-today', { fullPage: true });
  await page.getByRole('button', { name: 'Submit report' }).click();
  await page
    .getByText(/Report submitted/)
    .first()
    .waitFor();
  await mark(page, [page.getByText(/You can still change it until/).first()]);
  await shot(page, G, 'daily-submitted');

  // ---------- The team's daily updates ----------
  await open('/daily-updates/team');
  await mark(page, [
    page.getByRole('link', { name: 'Team', exact: true }),
    page.getByLabel('Day', { exact: true }),
    page.getByLabel('State', { exact: true }),
    page.getByRole('link', { name: 'Period', exact: true }),
  ]);
  await shot(page, G, 'team-monitor', { fullPage: true });
  await open('/daily-updates/team', phone);
  await shot(phone, G, 'phone-team-monitor', { fullPage: true });
  await open('/daily-updates/team/period');
  await mark(page, [page.getByLabel('From', { exact: true }), page.getByLabel('To', { exact: true })]);
  await shot(page, G, 'team-period', { fullPage: true });
  await open(`/daily-updates/people/${zara}`);
  await shot(page, G, 'person-days', { fullPage: true });
  const days = await page.evaluate(async (id) => (await fetch(`/api/v1/daily-reports/people/${id}/days`)).text(), zara);
  const reportId = days.match(/"report":\{"id":(\d+)/)[1];
  await open(`/daily-updates/${reportId}`);
  await shot(page, G, 'team-report', { fullPage: true });

  // ---------- Excused days (only if an Admin allows it: given here for the pictures) ----------
  await grantToRole('MANAGER', 'daily_reports.manage_exceptions');
  await signIn(page, people.bilal.email);
  await open('/daily-updates/exceptions');
  await mark(page, [
    page.getByRole('link', { name: 'Excused days' }),
    page.getByRole('button', { name: 'Excuse days' }),
  ]);
  await shot(page, G, 'excused-days');
  await page.getByRole('button', { name: 'Excuse days' }).click();
  const excuse = page.getByRole('dialog');
  await excuse.waitFor();
  let next = new Date(Date.now() + 86400000);
  while ([0, 6].includes(next.getUTCDay())) next = new Date(next.getTime() + 86400000);
  await choose(excuse.getByLabel('Person', { exact: true }), 'Omar Farooq');
  await excuse.getByLabel('First day', { exact: true }).fill(next.toISOString().slice(0, 10));
  await excuse.getByLabel('Reason', { exact: true }).selectOption('TRAINING');
  await excuse.getByLabel('Note (optional)').fill('Accessibility course');
  await mark(page, [
    excuse.getByLabel('Person', { exact: true }),
    excuse.getByLabel('First day', { exact: true }),
    excuse.getByLabel('Reason', { exact: true }),
    excuse.getByRole('button', { name: 'Excuse', exact: true }),
  ]);
  await shot(page, G, 'excuse-days-dialog');
  await excuse.getByRole('button', { name: 'Excuse', exact: true }).click();
  await excuse.waitFor({ state: 'detached' });
  await page.waitForLoadState('networkidle');
  await shot(page, G, 'excused-days-list');

  // ---------- Team tasks ----------
  await open('/tasks/team');
  await page.getByRole('button', { name: 'Table' }).click();
  await mark(page, [page.getByRole('link', { name: 'Team tasks' }), page.getByLabel('Assignee', { exact: true })]);
  await shot(page, G, 'team-tasks');
  await open('/tasks/new');
  await page.getByLabel('Title', { exact: true }).fill('Test the pricing page on phones');
  await choose(page.getByRole('combobox', { name: /^Assignee/ }), 'Daniel Brooks');
  await page.getByLabel('Priority', { exact: true }).selectOption('HIGH');
  await mark(page, [
    page.getByLabel('Title', { exact: true }),
    page.getByRole('combobox', { name: /^Assignee/ }),
    page.getByRole('button', { name: 'Create task' }),
  ]);
  await shot(page, G, 'task-new-assign', { fullPage: true });
  await open(`/tasks/${tasks.pricing.id}`);
  await mark(page, [page.getByRole('button', { name: 'Reassign' })]);
  await shot(page, G, 'task-reassign-button');
  await page.getByRole('button', { name: 'Reassign' }).click();
  const reassign = page.getByRole('dialog');
  await reassign.waitFor();
  await choose(reassign.getByRole('combobox').first(), 'Omar Farooq');
  await shot(page, G, 'task-reassign-dialog');
  await reassign.getByRole('button', { name: 'Cancel' }).click();
  await open(`/tasks/${tasks.careers.id}`);
  await mark(page, [
    page.getByRole('button', { name: 'Complete' }),
    page.getByRole('button', { name: 'Back to in progress' }),
  ]);
  await shot(page, G, 'task-review');
  await open('/tasks/board');
  await page.getByLabel('Whose tasks', { exact: true }).selectOption({ label: 'Team tasks' });
  await page.waitForLoadState('networkidle');
  await mark(page, [page.getByLabel('Whose tasks', { exact: true })]);
  await shot(page, G, 'task-board');

  // ---------- A project he owns ----------
  await open(`/projects/${projects.web.id}`);
  await mark(page, [
    page
      .getByRole('link', { name: 'Edit' })
      .or(page.getByRole('button', { name: 'Edit' }))
      .first(),
    page.getByRole('button', { name: 'Archive' }),
    page.getByRole('button', { name: 'Add member' }),
    page.getByRole('link', { name: 'New sub-project' }).first(),
  ]);
  await shot(page, G, 'project-owner', { fullPage: true });
  await open(`/projects/${projects.web.id}/edit`);
  await shot(page, G, 'project-edit', { fullPage: true });

  // ---------- People ----------
  await open('/employees');
  await shot(page, G, 'employees');
  await open(`/employees/${zara}`);
  await shot(page, G, 'employee-detail', { fullPage: true });
  await open('/employees/tree');
  await mark(page, [
    page.getByRole('button', { name: 'Expand all' }),
    page.getByRole('button', { name: 'Collapse all' }),
  ]);
  await shot(page, G, 'reporting-tree');

  // ---------- Reports ----------
  await open('/reports');
  await mark(page, [
    page.getByLabel('Period', { exact: true }),
    page.getByLabel('Manager', { exact: true }),
    page.getByLabel('Person', { exact: true }),
    page.getByRole('button', { name: 'Download CSV' }),
  ]);
  await shot(page, G, 'reports-register', { fullPage: true });
  for (const [url, name] of [
    ['/reports/employees', 'reports-work-summary'],
    ['/reports/tasks', 'reports-task-performance'],
    ['/reports/projects', 'reports-project-progress'],
    ['/reports/team-capacity', 'reports-team-capacity'],
  ]) {
    await open(url);
    await shot(page, G, name, { fullPage: true });
  }

  // ---------- Notifications and account ----------
  for (const [url, name] of [
    ['/notifications', 'notifications'],
    ['/tasks/mine', 'my-tasks'],
    ['/daily-updates/history', 'daily-history'],
    ['/me/notifications', 'email-choices'],
    ['/me/profile', 'profile'],
    ['/me/password', 'password'],
    ['/me/sessions', 'sessions'],
  ]) {
    await open(url);
    await shot(page, G, name, { fullPage: true });
  }

  // ---------- Leading a project (Stage 6): give a task to anyone, and sub-projects ----------
  await open(`/tasks/new?projectId=${projects.web.id}`);
  await page.getByLabel('Title', { exact: true }).fill('Draw the pricing page icons');
  await choose(page.getByRole('combobox', { name: /^Assignee/ }), 'Mei Lin');
  await mark(page, [
    page.getByRole('combobox', { name: /^Assignee/ }),
    page.getByText('This person will be added to the project'),
  ]);
  await shot(page, G, 'lead-new-task', { clip: panel(page, 'Task') });

  await open(`/projects/${projects.web.id}/sub-projects/new`);
  await page.getByLabel('Name', { exact: true }).fill('Pricing page');
  await choose(page.getByRole('combobox', { name: /^Leads/ }), 'Daniel Brooks');
  await choose(page.getByRole('combobox', { name: /^Leads/ }), 'Mei Lin');
  await mark(page, [
    page.getByLabel('Name', { exact: true }),
    page.getByRole('combobox', { name: /^Leads/ }),
    page.getByRole('button', { name: 'Create sub-project' }),
  ]);
  await shot(page, G, 'sub-project-new', { fullPage: true });
  await page.getByRole('button', { name: 'Create sub-project' }).click();
  await page.getByText('Sub-project created.').waitFor();
  await open(`/projects/${projects.web.id}`);
  await mark(page, [
    panel(page, 'Sub-projects').getByRole('link', { name: 'Pricing page', exact: true }),
    panel(page, 'Sub-projects').getByRole('link', { name: 'New sub-project' }),
  ]);
  await shot(page, G, 'sub-projects', { clip: panel(page, 'Sub-projects') });

  await phone.context().close();
  await page.context().close();
}

// =========================================================================================================== Admin
/** Hides secrets in a picture: the QR code, the key under it and recovery codes are blurred (never readable). */
async function blurSecrets(page) {
  await page.evaluate(() => {
    const secret = /^([A-Z2-7]{4} ){3,}[A-Z2-7]{1,4}$|^[A-Z0-9]{5}-[A-Z0-9]{5}$/;
    for (const el of document.querySelectorAll('main *')) {
      if (el.children.length === 0 && secret.test(el.textContent.trim())) el.style.filter = 'blur(7px)';
    }
    for (const img of document.querySelectorAll('img[alt*="QR" i]')) img.style.filter = 'blur(10px)';
  });
}

/** Turns on two-step sign-in in the app, like a person would; returns the key (to make codes). */
async function turnOnTwoStep(page, password = PASSWORD, { pictures } = {}) {
  const { codeForStep, stepAt } = await import('../../server/src/services/totp.js');
  await page.goto(`${BASE}/me/two-step`);
  await page.getByRole('button', { name: 'Turn on two-step sign-in' }).click();
  await page.getByRole('dialog').getByLabel('Your password').fill(password);
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Confirm/ })
    .click();
  await page.getByAltText(/QR code/).waitFor();
  const secret = (
    await page
      .locator('main span')
      .filter({ hasText: /^([A-Z2-7]{4} ){3,}/ })
      .first()
      .innerText()
  ).replace(/\s/g, '');
  const code = codeForStep(secret, stepAt());
  if (pictures) {
    // The picture shows a made-up code; the real one is typed just before confirming.
    await page.getByLabel('Code from the app').fill('123456');
    await blurSecrets(page);
    await mark(page, [
      page.getByAltText(/QR code/),
      page.getByLabel('Code from the app'),
      page.getByRole('button', { name: 'Confirm and turn on' }),
    ]);
    await shot(page, pictures, 'two-step-connect', { fullPage: true });
  }
  await page.getByLabel('Code from the app').fill(code);
  await page.getByRole('button', { name: 'Confirm and turn on' }).click();
  await page.getByText('Save your recovery codes').waitFor();
  if (pictures) {
    await blurSecrets(page);
    await page.getByLabel('I have saved these codes').check();
    await mark(page, [page.getByLabel('I have saved these codes'), page.getByRole('button', { name: 'Done' })]);
    await shot(page, pictures, 'two-step-recovery-codes', { fullPage: true });
  } else {
    await page.getByLabel('I have saved these codes').check();
  }
  await page.getByRole('button', { name: 'Done' }).click();
  return secret;
}

async function adminGuide(browser, company, { projects }) {
  const G = 'admin';
  const { people } = company;
  const zara = people.zara.employeeId;
  console.log('Admin guide');
  const { page, phone } = await basics(browser, G, people, 'amina', {
    first: 'Ethan',
    last: 'Cole',
    email: 'ethan.cole@example.com',
  });
  const open = async (url, target = page) => {
    await target.goto(`${BASE}${url}`);
    await target.waitForLoadState('networkidle');
  };
  const confirmPassword = async () => {
    const dialog = page.getByRole('dialog', { name: 'Confirm your password' });
    await dialog.getByLabel('Your password').fill(PASSWORD);
    await dialog.getByRole('button', { name: /Confirm/ }).click();
    await dialog.waitFor({ state: 'detached' });
  };

  await open('/');
  await shot(page, G, 'home-dashboard', { fullPage: true });
  // Grove shell: open the module from the rail and picture its sub-menu.
  await page
    .getByRole('navigation', { name: 'Modules' })
    .first()
    .getByRole('link', { name: 'Admin', exact: true })
    .click();
  await page.waitForLoadState('networkidle');
  await shot(page, G, 'admin-menu', { clip: page.getByRole('navigation', { name: 'Main' }), pad: 0, maxHeight: 560 });

  // ---------- 1. Work calendar ----------
  await open('/admin/work-calendar');
  await mark(page, [
    page.getByLabel('Company time zone'),
    page.getByLabel('Reports are expected from'),
    page
      .getByRole('group', { name: 'Working days' })
      .or(page.getByText('Working days', { exact: true }))
      .first(),
    page.getByRole('button', { name: 'Save calendar' }),
  ]);
  await shot(page, G, 'work-calendar', { fullPage: true });
  const nextMonth = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  await page.getByLabel('Date', { exact: true }).fill(nextMonth);
  await page.getByLabel('Name', { exact: true }).fill('Company founding day');
  await mark(page, [
    page.getByLabel('Date', { exact: true }),
    page.getByLabel('Name', { exact: true }),
    page.getByRole('button', { name: 'Add to the list' }),
  ]);
  await shot(page, G, 'work-calendar-holiday', {
    clip: page.getByRole('heading', { name: 'Holidays and special days' }).locator('xpath=ancestor::section[1]'),
  });

  // ---------- 2. Reporting policy ----------
  await open('/admin/settings');
  await mark(page, [
    page.getByLabel('Employees must report by default'),
    page.getByLabel('Daily deadline (optional)'),
    page.getByLabel('Grace period in minutes'),
    page.getByLabel('Edit window in working days'),
    page.getByRole('button', { name: 'Save policy' }),
  ]);
  await shot(page, G, 'reporting-policy', { fullPage: true });

  // ---------- 3. Reminders ----------
  await open('/admin/notifications/rules');
  const firstRule = page.getByRole('heading', { name: 'Daily update missing' }).locator('xpath=ancestor::section[1]');
  await mark(page, [
    firstRule.getByLabel('Send this notification'),
    firstRule.getByLabel('Also send by email'),
    firstRule.getByRole('button', { name: 'Save' }),
  ]);
  await shot(page, G, 'reminders', { clip: firstRule });
  await shot(page, G, 'reminders-page');

  // ---------- 4. Email ----------
  await open('/admin/email');
  // The settings form, found by its fields' exact labels; the picture shows its panel.
  const field = (label) => page.getByLabel(label, { exact: true });
  await field('Server').fill('smtp.example.com');
  await field('Port').fill('587');
  await field('User name (optional)').fill('olivepulse@example.com');
  await field('Sender name').fill('OlivePulse');
  await field('Sender address').fill('olivepulse@example.com');
  await mark(page, [
    field('Server'),
    field('Port'),
    field('Connection security'),
    field('Password'),
    field('Sender address'),
    field('Send real emails with this server'),
    page.getByRole('button', { name: 'Save email settings' }),
  ]);
  const panelOf = (heading) =>
    page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: heading, exact: true }) })
      .last();
  await shot(page, G, 'email-settings', { clip: panelOf('Mail server (SMTP)') });
  await mark(page, [page.getByRole('button', { name: 'Send test email' })]);
  await shot(page, G, 'email-test', { clip: panelOf('Test email') });
  await open('/admin/notifications/deliveries');
  await shot(page, G, 'email-log', { fullPage: true });

  // ---------- 5. People ----------
  await open('/employees/new');
  await page.getByLabel('First name').fill('Priya');
  await page.getByLabel('Last name').fill('Nair');
  await page.getByLabel('Job title (optional)').fill('Marketing Manager');
  await page.getByLabel('Work email').fill('priya.nair@example.com');
  await page.getByLabel('Role', { exact: true }).selectOption('MANAGER');
  await choose(page.getByLabel('Reporting manager'), 'Amina Rahman');
  await mark(page, [
    page.getByLabel('First name'),
    page.getByLabel('Work email'),
    page.getByLabel('Role', { exact: true }),
    page.getByLabel('Reporting manager'),
    page.getByRole('radio', { name: /Inherit/ }),
    page.getByRole('button', { name: 'Create and send invitation' }),
  ]);
  await shot(page, G, 'employee-new', { fullPage: true });
  await page.getByRole('button', { name: 'Create and send invitation' }).click();
  await page.getByRole('heading', { name: 'Priya Nair' }).waitFor();
  await page.waitForLoadState('networkidle');
  await shot(page, G, 'employee-invited');

  // ---------- 6. Permissions ----------
  await open('/admin/permissions');
  const cell = page.getByLabel('Manager: Record excused days').first();
  await cell.scrollIntoViewIfNeeded();
  await mark(page, [cell]);
  await shot(page, G, 'permissions');
  await cell.click();
  const saveChanges = page.getByRole('button', { name: /^Save 1 change/ });
  await mark(page, [page.getByRole('button', { name: 'Discard' }), saveChanges]);
  await shot(page, G, 'permissions-changed');
  await saveChanges.click();
  await page.getByRole('dialog').waitFor();
  await shot(page, G, 'permissions-confirm');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Discard' }).click();

  // ---------- Daily administration: one employee ----------
  await open(`/employees/${zara}`);
  await mark(page, [
    page.getByRole('link', { name: 'Edit' }).first(),
    page.getByRole('button', { name: 'Deactivate' }),
    page.getByRole('button', { name: 'Change role' }),
    page.getByRole('button', { name: 'Change manager' }),
    page.getByRole('button', { name: 'Sign out everywhere' }),
    page.getByRole('button', { name: 'Save requirement' }),
  ]);
  await shot(page, G, 'employee-detail', { fullPage: true });
  for (const [button, name] of [
    ['Change role', 'employee-change-role'],
    ['Change manager', 'employee-change-manager'],
    ['Deactivate', 'employee-deactivate'],
  ]) {
    await page.getByRole('button', { name: button }).click();
    await page.getByRole('dialog').waitFor();
    await shot(page, G, name);
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
  }
  await open(`/employees/${zara}/edit`);
  await shot(page, G, 'employee-edit', { fullPage: true });
  await open('/employees');
  await shot(page, G, 'employees');

  // ---------- Excused days ----------
  await open('/daily-updates/exceptions');
  await mark(page, [page.getByRole('button', { name: 'Excuse days' })]);
  await shot(page, G, 'excused-days');
  await page.getByRole('button', { name: 'Excuse days' }).click();
  const excuse = page.getByRole('dialog');
  await excuse.waitFor();
  let next = new Date(Date.now() + 86400000);
  while ([0, 6].includes(next.getUTCDay())) next = new Date(next.getTime() + 86400000);
  await choose(excuse.getByLabel('Person', { exact: true }), 'Sofia Rossi');
  await excuse.getByLabel('First day', { exact: true }).fill(next.toISOString().slice(0, 10));
  await excuse.getByLabel('Reason', { exact: true }).selectOption('LEAVE');
  await excuse.getByLabel('Note (optional)').fill('Annual leave');
  await mark(page, [
    excuse.getByLabel('Person', { exact: true }),
    excuse.getByLabel('First day', { exact: true }),
    excuse.getByLabel('Last day (optional)'),
    excuse.getByLabel('Reason', { exact: true }),
    excuse.getByRole('button', { name: 'Excuse', exact: true }),
  ]);
  await shot(page, G, 'excuse-days-dialog');
  await excuse.getByRole('button', { name: 'Excuse', exact: true }).click();
  await excuse.waitFor({ state: 'detached' });

  // ---------- Correcting a report ----------
  const days = await page.evaluate(async (id) => (await fetch(`/api/v1/daily-reports/people/${id}/days`)).text(), zara);
  const reportId = days.match(/"report":\{"id":(\d+)/)[1];
  await open(`/daily-updates/${reportId}`);
  await mark(page, [page.getByRole('link', { name: 'Correct report' })]);
  await shot(page, G, 'report-correct-button');
  await open(`/daily-updates/${reportId}/correct`);
  await page.getByLabel('Reason for the correction').fill('Zara asked to add the time of the design review.');
  await mark(page, [
    page.getByLabel('Reason for the correction'),
    page.getByRole('button', { name: 'Save correction' }),
  ]);
  await shot(page, G, 'report-correct', { fullPage: true });

  // ---------- Finished days ----------
  await open('/admin/finished-days');
  await page.getByLabel('First day').fill(company.days[0]);
  await page.getByLabel('Last day').fill(company.days.at(-1));
  await page.getByRole('button', { name: 'Show what would change' }).click();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(400);
  await mark(page, [
    page.getByLabel('First day'),
    page.getByLabel('Last day'),
    page.getByRole('button', { name: 'Show what would change' }),
  ]);
  await shot(page, G, 'finished-days', { fullPage: true });

  // ---------- Projects ----------
  await open('/projects/new');
  await page.getByLabel('Name', { exact: true }).fill('Customer portal');
  await choose(page.getByLabel('Owner'), 'Hina Siddiqui');
  await mark(page, [
    page.getByLabel('Name', { exact: true }),
    page.getByLabel('Project code'),
    page.getByLabel('Owner'),
    page.getByRole('button', { name: 'Create project' }),
  ]);
  await shot(page, G, 'project-new', { fullPage: true });

  // ---------- Reports, the audit log, sessions, system status ----------
  await open('/reports/activity');
  await mark(page, [
    page.getByLabel('Period', { exact: true }),
    page.getByLabel('About', { exact: true }),
    page.getByLabel('Done by', { exact: true }),
    page.getByLabel('Event', { exact: true }),
    page.getByRole('button', { name: 'Download CSV' }),
  ]);
  await shot(page, G, 'reports-activity', { fullPage: true });
  await open('/reports');
  await shot(page, G, 'reports-register', { fullPage: true });
  await open('/admin/audit');
  await mark(page, [page.getByLabel('Action', { exact: true }), page.getByLabel('From', { exact: true })]);
  await shot(page, G, 'audit-log');
  await open('/admin/sessions');
  await shot(page, G, 'all-sessions');
  await open('/system/status');
  await shot(page, G, 'system-status', { fullPage: true });

  // ---------- Two-step sign-in: removing it for another Admin (Lucas, who lost his phone) ----------
  const lucas = await openPage(browser);
  await signIn(lucas, people.lucas.email);
  await turnOnTwoStep(lucas);
  await lucas.context().close();
  await open(`/employees/${people.lucas.employeeId}`);
  await mark(page, [page.getByRole('button', { name: 'Remove two-step sign-in' })]);
  await shot(page, G, 'two-step-remove-button');
  await page.getByRole('button', { name: 'Remove two-step sign-in' }).click();
  const remove = page.getByRole('dialog', { name: 'Remove two-step sign-in?' });
  await remove.waitFor();
  await remove.getByLabel('Reason (optional)').fill('Lucas lost his phone and his recovery codes.');
  await shot(page, G, 'two-step-remove-dialog');
  await remove.getByRole('button', { name: 'Cancel' }).click();

  // ---------- Project Leads and files (Stage 6) ----------
  await open(`/projects/${projects.web.id}`);
  await mark(page, [page.getByLabel('Role of Zara Khan'), page.getByRole('button', { name: 'Add member' })]);
  await shot(page, G, 'project-leads', { clip: panel(page, 'Members') });
  await open(`/daily-updates/${zaraTodayReportId}`);
  await panel(page, 'Files').waitFor();
  await mark(page, [
    panel(page, 'Files')
      .getByRole('button', { name: /^Remove / })
      .first(),
  ]);
  await shot(page, G, 'report-remove-file', { clip: panel(page, 'Files') });

  // ---------- Two-step sign-in: Amina turns it on (last: from now on she needs a code) ----------
  await open('/me/two-step');
  await mark(page, [page.getByRole('button', { name: 'Turn on two-step sign-in' })]);
  await shot(page, G, 'two-step-off');
  await turnOnTwoStep(page, PASSWORD, { pictures: G });
  await page.waitForLoadState('networkidle');
  await mark(page, [
    page.getByRole('button', { name: 'Make new recovery codes' }),
    page.getByRole('button', { name: 'Turn off two-step sign-in' }),
  ]);
  await shot(page, G, 'two-step-on', { fullPage: true });
  const fresh = await openPage(browser);
  await fresh.goto(`${BASE}/login`);
  await fresh.getByLabel('Email').fill(people.amina.email);
  await fresh.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await fresh.getByRole('button', { name: 'Sign in' }).click();
  await fresh.getByRole('heading', { name: 'Two-step sign-in' }).waitFor();
  await mark(fresh, [fresh.getByLabel('Code', { exact: true }), fresh.getByRole('button', { name: 'Continue' })]);
  await shot(fresh, G, 'two-step-sign-in');
  await fresh.context().close();

  await phone.context().close();
  await page.context().close();
}

// ============================================================================================================ main
const company = await createDemoCompany();
const stop = await startServers();
const browser = await launchBrowser();
try {
  const work = await createDemoWork(browser, company);
  if (!only || only === 'employee') await employeeGuide(browser, company, work);
  if (!only || only === 'manager') await managerGuide(browser, company, work);
  if (!only || only === 'admin') await adminGuide(browser, company, work);
} finally {
  await browser.close();
  stop();
}
