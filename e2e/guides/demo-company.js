/**
 * The made-up company in the user-guide pictures (olivepulse_test ONLY). Every name is invented and every address is
 * @example.com, so no real person, email or password ever appears in a guide.
 *
 *   Amina Rahman (Admin, HR & Operations Lead)
 *   ├─ Bilal Qureshi (Manager, Engineering Manager)
 *   │   ├─ Zara Khan (Frontend Developer)  ← the person in the Employee guide
 *   │   ├─ Omar Farooq (Backend Developer)
 *   │   └─ Daniel Brooks (QA Engineer)
 *   ├─ Hina Siddiqui (Manager, Design Lead)
 *   │   ├─ Mei Lin (UI Designer)
 *   │   └─ Sofia Rossi (Content Writer)
 *   ├─ Ravi Menon (Consultant, exempt from daily updates)
 *   └─ Lucas Silva (Admin, IT Administrator, exempt)
 *
 * This file writes the people, the work calendar and two weeks of past daily updates straight into the test database
 * (past days need past submission times, which the app itself cannot create). Projects, tasks and comments are made
 * through the app's own API afterwards (see screenshots.mjs), so they get their real history and notifications.
 */
import { TEST_ENV } from '../support/env.js';

export const PEOPLE = {
  amina: { first: 'Amina', last: 'Rahman', role: 'ADMIN', job: 'HR & Operations Lead', code: 'EMP-0001' },
  bilal: {
    first: 'Bilal',
    last: 'Qureshi',
    role: 'MANAGER',
    job: 'Engineering Manager',
    code: 'EMP-0002',
    manager: 'amina',
  },
  hina: { first: 'Hina', last: 'Siddiqui', role: 'MANAGER', job: 'Design Lead', code: 'EMP-0003', manager: 'amina' },
  zara: {
    first: 'Zara',
    last: 'Khan',
    role: 'EMPLOYEE',
    job: 'Frontend Developer',
    code: 'EMP-0004',
    manager: 'bilal',
  },
  omar: {
    first: 'Omar',
    last: 'Farooq',
    role: 'EMPLOYEE',
    job: 'Backend Developer',
    code: 'EMP-0005',
    manager: 'bilal',
  },
  daniel: { first: 'Daniel', last: 'Brooks', role: 'EMPLOYEE', job: 'QA Engineer', code: 'EMP-0006', manager: 'bilal' },
  mei: { first: 'Mei', last: 'Lin', role: 'EMPLOYEE', job: 'UI Designer', code: 'EMP-0007', manager: 'hina' },
  sofia: { first: 'Sofia', last: 'Rossi', role: 'EMPLOYEE', job: 'Content Writer', code: 'EMP-0008', manager: 'hina' },
  ravi: {
    first: 'Ravi',
    last: 'Menon',
    role: 'EMPLOYEE',
    job: 'Consultant',
    code: 'EMP-0009',
    manager: 'amina',
    exempt: true,
  },
  // The second Admin: the Admin guide shows removing his two-step sign-in after he lost his phone.
  lucas: {
    first: 'Lucas',
    last: 'Silva',
    role: 'ADMIN',
    job: 'IT Administrator',
    code: 'EMP-0010',
    manager: 'amina',
    exempt: true,
  },
};

const DAY = 86400000;
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (date, n) => iso(new Date(new Date(`${date}T00:00:00Z`).getTime() + n * DAY));
const weekday = (date) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7; // 1 = Monday … 7 = Sunday

/** The last `n` working days (Monday–Friday) before today, oldest first. */
export function pastWorkingDays(n, today = iso(new Date())) {
  const days = [];
  for (let d = addDays(today, -1); days.length < n; d = addDays(d, -1)) if (weekday(d) <= 5) days.push(d);
  return days.reverse();
}

// Realistic entries for the past daily updates: [type, what was done, minutes].
const WORK = {
  zara: [
    ['TASK', 'Built the pricing table layout and the monthly / yearly switch', 240],
    ['MEETING', 'Daily stand-up with the web team', 15],
    ['TASK', 'Fixed spacing issues on the careers page for phones', 120],
    ['OTHER', 'Reviewed a teammate’s changes to the navigation', 45],
  ],
  omar: [
    ['TASK', 'Added the newsletter sign-up endpoint and its tests', 210],
    ['MEETING', 'Daily stand-up with the web team', 15],
    ['TASK', 'Improved the speed of the search results page', 150],
  ],
  daniel: [
    ['TASK', 'Tested the contact form on phones and tablets', 180],
    ['MEETING', 'Bug triage with Bilal', 30],
    ['TASK', 'Wrote test cases for the pricing page', 120],
  ],
  mei: [
    ['TASK', 'Designed the onboarding screens for the mobile app', 240],
    ['MEETING', 'Design review with Hina', 45],
    ['TASK', 'Prepared icons for the pricing page', 90],
  ],
  sofia: [
    ['TASK', 'Wrote the copy for the careers page', 180],
    ['MEETING', 'Content planning call', 30],
    ['TASK', 'Proofread the product pages', 120],
  ],
  bilal: [
    ['MEETING', 'Sprint planning with the web team', 60],
    ['OTHER', 'One-to-one meetings with the team', 90],
    ['TASK', 'Reviewed the website relaunch plan', 120],
  ],
  hina: [
    ['MEETING', 'Design review with Mei', 45],
    ['TASK', 'Planned the mobile app onboarding flow', 150],
  ],
};

/**
 * Creates the company. Returns { people: { key: { userId, employeeId, email, name } }, days, missingDay, lateDay,
 * excusedDay }. Must run with the test settings (TEST_ENV) and refuses any database not ending in _test.
 */
export async function createDemoCompany() {
  Object.assign(process.env, TEST_ENV);
  if (!/_test$/.test(process.env.DB_NAME)) throw new Error('The demo company goes into the test database only.');
  const helpers = await import('../../server/tests/helpers.js');
  const models = await import('../../server/src/database/models/index.js');
  const { freezeFinishedDays } = await import('../../server/src/modules/dailyReports/freeze.service.js');
  const { sequelize, Employee, WorkCalendar, WorkCalendarDay, DailyReport, DailyReportEntry, DailyReportException } =
    models;

  await helpers.resetData();
  const today = iso(new Date());
  const days = pastWorkingDays(10, today);
  const startedOn = days[0];

  // ---------- People ----------
  const people = {};
  for (const [key, p] of Object.entries(PEOPLE)) {
    const email = `${p.first}.${p.last}@example.com`.toLowerCase();
    const managerEmployeeId = p.manager ? people[p.manager].employeeId : null;
    const created = await helpers.createPerson({ role: p.role, email, managerEmployeeId });
    await Employee.update(
      {
        firstName: p.first,
        lastName: p.last,
        displayName: `${p.first} ${p.last}`,
        employeeCode: p.code,
        jobTitle: p.job,
        hiredOn: addDays(today, -400),
        dailyRequirementOverride: p.exempt ? 'EXEMPT' : 'INHERIT',
      },
      { where: { id: created.employee.id } },
    );
    people[key] = {
      userId: Number(created.user.id),
      employeeId: Number(created.employee.id),
      email,
      name: `${p.first} ${p.last}`,
      role: p.role,
    };
  }

  // ---------- Work calendar (Monday–Friday, UTC) and reporting policy: due 6:00 pm, 30 minutes' grace ----------
  const calendar = await WorkCalendar.create({
    name: 'Company',
    timezone: 'UTC',
    activeFrom: startedOn,
    isDefault: true,
  });
  await WorkCalendarDay.bulkCreate(
    [1, 2, 3, 4, 5, 6, 7].map((weekdayIso) => ({ calendarId: calendar.id, weekdayIso, isWorking: weekdayIso <= 5 })),
  );
  const setting = (key, value) =>
    sequelize.query('REPLACE INTO system_settings (setting_key, value_json) VALUES (?, ?)', {
      replacements: [key, JSON.stringify(value)],
    });
  await setting('daily_reporting.cutoff_time', '18:00');
  await setting('daily_reporting.grace_minutes', 30);

  // ---------- Two weeks of past daily updates ----------
  // Zara: one late day, one missing day (she writes it in the guide) and one day of leave (excused).
  const lateDay = days[3];
  const missingDay = days[7];
  const excusedDay = days[5];
  const skip = { zara: [missingDay, excusedDay], omar: [days[6]], sofia: [days[2]] };
  const late = { zara: [lateDay], daniel: [days[4]] };
  for (const [key, entries] of Object.entries(WORK)) {
    for (const [i, date] of days.entries()) {
      if (skip[key]?.includes(date)) continue;
      const isLate = Boolean(late[key]?.includes(date));
      // On time: around 5 pm. Late: the next morning at 9:20 (after 6:00 pm + 30 minutes' grace).
      const submittedAt = isLate
        ? new Date(`${addDays(date, 1)}T09:20:00Z`)
        : new Date(`${date}T${16 + (i % 2)}:${String(10 + ((i * 7) % 45)).padStart(2, '0')}:00Z`);
      const report = await DailyReport.create({
        employeeId: people[key].employeeId,
        workDate: date,
        status: 'SUBMITTED',
        summary: null,
        blockers: key === 'omar' && i === 8 ? 'Waiting for the email provider account' : null,
        submittedAt,
        firstSubmittedAt: submittedAt,
        isLate,
        cutoffAt: new Date(`${date}T18:30:00Z`),
      });
      const picked = [entries[i % entries.length], entries[(i + 1) % entries.length]];
      await DailyReportEntry.bulkCreate(
        picked.map(([workType, description, minutesSpent], sortOrder) => ({
          dailyReportId: report.id,
          workType,
          description,
          minutesSpent,
          sortOrder,
        })),
      );
    }
  }
  // Today: a few people have already sent their update (Zara has not: the Employee guide shows her writing it).
  for (const [key, minutesAgo] of [
    ['omar', 95],
    ['daniel', 70],
    ['mei', 40],
  ]) {
    const submittedAt = new Date(Date.now() - minutesAgo * 60000);
    const report = await DailyReport.create({
      employeeId: people[key].employeeId,
      workDate: today,
      status: 'SUBMITTED',
      submittedAt,
      firstSubmittedAt: submittedAt,
      isLate: false,
      cutoffAt: new Date(`${today}T18:30:00Z`),
    });
    await DailyReportEntry.bulkCreate(
      WORK[key].slice(0, 2).map(([workType, description, minutesSpent], sortOrder) => ({
        dailyReportId: report.id,
        workType,
        description,
        minutesSpent,
        sortOrder,
      })),
    );
  }
  await DailyReportException.create({
    employeeId: people.zara.employeeId,
    workDate: excusedDay,
    reasonCode: 'LEAVE',
    note: 'Annual leave',
    approvedByUserId: people.bilal.userId,
  });
  // Save the finished days, as the worker does every few minutes.
  for (;;) {
    const result = await freezeFinishedDays({ maxRows: 10000 });
    if (!result.more) break;
  }
  await sequelize.close();
  return { people, days, today, lateDay, missingDay, excusedDay };
}

/**
 * Gives a role one more permission, as an Admin could on the Permissions page (test database only). Used for
 * pictures of things an Admin may allow, e.g. Managers excusing days. People must sign in again to get it.
 * @param {'ADMIN'|'MANAGER'|'EMPLOYEE'} roleCode
 * @param {string} permission e.g. "daily_reports.manage_exceptions"
 */
export async function grantToRole(roleCode, permission) {
  Object.assign(process.env, TEST_ENV);
  if (!/_test$/.test(process.env.DB_NAME)) throw new Error('Test database only.');
  const { createRequire } = await import('node:module');
  const mysql = createRequire(new URL('../../server/package.json', import.meta.url))('mysql2/promise');
  const db = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });
  const [resource, action] = permission.split('.');
  try {
    const [result] = await db.query(
      `INSERT IGNORE INTO role_permissions (role_id, permission_id)
       SELECT r.id, p.id FROM roles r, permissions p JOIN resources res ON res.id = p.resource_id
       WHERE r.code = ? AND res.code = ? AND p.action_code = ?`,
      [roleCode, resource, action],
    );
    if (result.affectedRows === 0) throw new Error(`Could not grant ${permission} to ${roleCode}`);
  } finally {
    await db.end();
  }
}
