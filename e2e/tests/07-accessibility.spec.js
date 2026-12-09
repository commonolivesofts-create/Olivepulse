import { test } from '@playwright/test';
import { company, expectAccessible, signIn, welcome } from '../support/helpers.js';

/**
 * Accessibility scan in every CI run (D-91, 5D-2): no serious or critical WCAG 2.2 A/AA problems on the
 * signed-out pages and the main pages of each role. A new page that breaks this fails the build.
 * Every page is scanned in BOTH modes (Stage 20: dark is the default; light is chosen with the sun/moon button,
 * saved as op_mode). The mode is set in the browser's storage before each page loads.
 */
const THEMES = ['light', 'dark'];
const useMode = (page, theme) => page.addInitScript((mode) => window.localStorage.setItem('op_mode', mode), theme);

for (const theme of THEMES) {
  test(`signed-out pages (${theme})`, async ({ page }) => {
    await useMode(page, theme);
    for (const url of ['/login', '/forgot-password', '/this-page-does-not-exist']) {
      await page.goto(url);
      await expectAccessible(page, `${url} (${theme})`);
    }
  });
}

const PAGES = {
  admin: [
    '/',
    '/tasks',
    '/tasks/board',
    '/projects',
    '/employees',
    '/employees/tree',
    '/daily-updates/today',
    '/daily-updates/team',
    '/reports/daily-compliance',
    '/reports/employees',
    '/reports/tasks',
    '/reports/projects',
    '/reports/team-capacity',
    '/reports/activity',
    '/admin/settings',
    '/admin/work-calendar',
    '/admin/finished-days',
    '/admin/notifications/rules',
    '/admin/email',
    '/admin/permissions',
    '/admin/audit',
    '/system/status',
    '/me/two-step',
    // Stage 21C: the approval workspaces
    '/tasks/approvals',
    '/hrms/approvals',
    '/hrms/leave/approvals',
    // Stage 21D: the roster grids
    '/hrms/attendance/month',
    '/hrms/leave/calendar',
    // Stage 21E: report centre analytics and export centre
    '/hrms/reports',
    // Stage 21F: settings layouts
    '/hrms/biometric',
  ],
  manager: ['/', '/tasks/team', '/daily-updates/team/period', '/reports/daily-compliance'],
  // The last one is the "no access" page: an Employee may not open the settings.
  indirect: ['/', '/tasks/mine', '/daily-updates/history', '/me/profile', '/notifications', '/admin/settings'],
};

for (const theme of THEMES) {
  for (const [who, urls] of Object.entries(PAGES)) {
    test(`main pages as ${who} (${theme})`, async ({ page }) => {
      // Several pages are scanned in one test (the Admin has the most), so it gets more than the usual minute.
      test.setTimeout(180000);
      await useMode(page, theme);
      await signIn(page, company().people[who].email);
      await welcome(page);
      for (const url of urls) {
        await page.goto(url);
        await page.waitForLoadState('networkidle');
        await expectAccessible(page, `${who} ${url} (${theme})`);
      }
    });
  }
}

// Stage 21A: the Attendance & HR dashboard (Home in that workspace), in both modes.
for (const theme of THEMES) {
  test(`attendance dashboard (${theme})`, async ({ page }) => {
    await useMode(page, theme);
    await page.addInitScript(() => window.localStorage.setItem('olivepulse.app', 'hrms'));
    await signIn(page, company().people.admin.email);
    await welcome(page);
    await page.goto('/');
    await page.getByRole('heading', { name: 'Check-in flow' }).waitFor();
    await page.waitForLoadState('networkidle');
    await expectAccessible(page, `attendance dashboard (${theme})`);
  });
}

// Stage 21D: the team shift roster (Schedule → Team), in both modes.
for (const theme of THEMES) {
  test(`team shift roster (${theme})`, async ({ page }) => {
    await useMode(page, theme);
    await page.addInitScript(() => window.localStorage.setItem('olivepulse.app', 'hrms'));
    await signIn(page, company().people.admin.email);
    await welcome(page);
    await page.goto('/hrms/calendar');
    await page.getByRole('button', { name: 'Team', exact: true }).click();
    await page.getByRole('heading', { name: 'Team shifts' }).waitFor();
    await page.waitForLoadState('networkidle');
    await expectAccessible(page, `team shift roster (${theme})`);
  });
}
