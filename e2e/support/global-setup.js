import { mkdirSync, writeFileSync } from 'node:fs';
import { TEST_ENV } from './env.js';

/**
 * Runs once before the browser tests: empties olivepulse_test and creates a small company with the same
 * helpers as the server tests (tests/helpers.js), plus a work calendar. The people and their ids are saved in
 * e2e/.state/company.json for the tests.
 *   admin ─┬─ manager ─┬─ report
 *          │           └─ subManager ── indirect
 *          └─ peerManager ── peerReport
 *   and mfaAdmin (a second Admin, for the two-step sign-in test), plus dailyMissing, dailyExempt and dailySubmitter
 *   under manager (only for the daily-update tests)
 */
export default async function globalSetup() {
  // The server code reads its settings when it is first imported: set the test ones first.
  Object.assign(process.env, TEST_ENV);
  const helpers = await import('../../server/tests/helpers.js');
  const { sequelize, Employee, WorkCalendar, WorkCalendarDay } =
    await import('../../server/src/database/models/index.js');
  try {
    await helpers.resetData();
    const company = await helpers.createCompany();
    // A separate Admin for the two-step sign-in test, so turning it on cannot affect the other tests.
    company.mfaAdmin = await helpers.createPerson({ role: 'ADMIN' });
    // People only the daily-update tests use (04). Daily updates are auto-filled from task activity, and earlier
    // tests do task work as the main people, so those already have a filled draft for today that the worker
    // submits instead of sending a "missing" reminder.
    const underManager = { managerEmployeeId: company.manager.employee.id };
    company.dailyMissing = await helpers.createPerson(underManager);
    company.dailyExempt = await helpers.createPerson(underManager);
    company.dailySubmitter = await helpers.createPerson(underManager);
    const today = new Date().toISOString().slice(0, 10);
    const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
    await Employee.update({ hiredOn: daysAgo(60) }, { where: {} });
    // Every day is a working day, so the tests behave the same on any weekday.
    const calendar = await WorkCalendar.create({
      name: 'Company',
      timezone: 'UTC',
      activeFrom: daysAgo(14),
      isDefault: true,
    });
    await WorkCalendarDay.bulkCreate(
      [1, 2, 3, 4, 5, 6, 7].map((weekdayIso) => ({ calendarId: calendar.id, weekdayIso, isWorking: true })),
    );

    const people = Object.fromEntries(
      Object.entries(company).map(([key, p]) => [
        key,
        {
          email: p.user.email,
          userId: Number(p.user.id),
          employeeId: Number(p.employee.id),
          name: p.employee.displayName,
        },
      ]),
    );
    mkdirSync(new URL('../.state/', import.meta.url), { recursive: true });
    writeFileSync(new URL('../.state/company.json', import.meta.url), JSON.stringify({ today, people }, null, 2));
  } finally {
    await sequelize.close();
  }
}
