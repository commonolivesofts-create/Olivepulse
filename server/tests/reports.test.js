import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, Employee } from '../src/database/models/index.js';
import { freezeFinishedDays } from '../src/modules/dailyReports/freeze.service.js';
import { csvCell, toCsv } from '../src/modules/reports/csv.js';
import { resolvePeriod } from '../src/modules/reports/period.js';
import { addDays, localDate } from '../src/utils/workTime.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/**
 * Stage 5A reports (D-75 … D-80): scope, the daily submission register on saved finished days, the employee
 * work summary from task history, drill-downs, CSV exports — and that screen, totals and CSV always agree.
 */
const app = buildApp({ rateLimits: { exports: 5 } });
let c;
let admin;
const today = () => localDate(new Date(), 'UTC');
const day = (n) => addDays(today(), n);
const eid = (person) => Number(person.employee.id);
const entry = (extra) => ({ workType: 'MEETING', description: 'Planning', minutesSpent: 30, ...extra });
const custom = (from = day(-10), to = today()) => `period=custom&from=${from}&to=${to}`;
const ids = (rows) => rows.map((row) => row.employee.id).sort((a, b) => a - b);
const get = (session, url) => session.agent.get(`/api/v1/reports${url}`);
const rowOf = (res, person) => res.body.data.rows.find((row) => row.employee.id === eid(person));

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  await Employee.update({ hiredOn: day(-30) }, { where: {} });
  admin = await signIn(app, { user: c.admin.user });
  await send(admin, 'put', '/api/v1/admin/work-calendar').send({
    timezone: 'UTC',
    workingWeekdays: [1, 2, 3, 4, 5, 6, 7],
    activeFrom: day(-10),
  });
});

describe('date presets (RPT-001, D-76)', () => {
  const calendar = { timezone: 'Asia/Karachi' };
  // Saturday 17 Oct 2026, 10:00 in Karachi (05:00 UTC).
  const now = new Date('2026-10-17T05:00:00Z');

  it('uses the company time zone, Monday weeks and periods that end today', () => {
    expect(resolvePeriod(calendar, { period: 'today' }, now)).toMatchObject({ from: '2026-10-17', to: '2026-10-17' });
    expect(resolvePeriod(calendar, { period: 'this_week' }, now)).toMatchObject({
      from: '2026-10-12',
      to: '2026-10-17',
    });
    expect(resolvePeriod(calendar, { period: 'this_month' }, now)).toMatchObject({
      from: '2026-10-01',
      to: '2026-10-17',
    });
    const last = resolvePeriod(calendar, { period: 'last_month' }, now);
    expect(last).toMatchObject({ from: '2026-09-01', to: '2026-09-30' });
    expect(last.startAt.toISOString()).toBe('2026-08-31T19:00:00.000Z'); // midnight in Karachi
    expect(last.asOf.toISOString()).toBe('2026-09-30T19:00:00.000Z'); // end of the period, not now
    // A custom period never goes past today.
    expect(resolvePeriod(calendar, { period: 'custom', from: '2026-10-10', to: '2026-12-31' }, now).to).toBe(
      '2026-10-17',
    );
  });

  it('refuses incomplete, reversed and too long custom periods', async () => {
    expect((await get(admin, '/daily-compliance?period=custom&from=2026-01-01')).body.error.details[0].field).toBe(
      'to',
    );
    expect((await get(admin, `/daily-compliance?${custom(day(-1), day(-2))}`)).body.error.details[0].field).toBe(
      'from',
    );
    expect((await get(admin, `/daily-compliance?${custom(day(-400), day(-1))}`)).body.error.details[0].field).toBe(
      'from',
    );
  });
});

describe('who is in a report (D-75)', () => {
  it('follows the data scope; filters outside it return nothing', async () => {
    const all = await get(admin, `/daily-compliance?${custom()}`);
    expect(all.body.data.rows).toHaveLength(7);

    const manager = await signIn(app, { user: c.manager.user });
    const mine = await get(manager, `/daily-compliance?${custom()}`);
    expect(ids(mine.body.data.rows)).toEqual(
      [eid(c.manager), eid(c.report), eid(c.subManager), eid(c.indirect)].sort((a, b) => a - b),
    );
    // The subManager's tree only.
    const sub = await get(manager, `/daily-compliance?${custom()}&managerId=${eid(c.subManager)}`);
    expect(ids(sub.body.data.rows)).toEqual([eid(c.subManager), eid(c.indirect)].sort((a, b) => a - b));
    // A peer's tree or a peer: empty, not an error.
    expect(
      (await get(manager, `/daily-compliance?${custom()}&managerId=${eid(c.peerManager)}`)).body.data.rows,
    ).toEqual([]);
    expect((await get(manager, `/employees?${custom()}&employeeId=${eid(c.peerReport)}`)).body.data.rows).toEqual([]);
    expect((await get(manager, `/employees/${eid(c.peerReport)}/tasks?${custom()}&kind=assigned`)).status).toBe(404);
    expect((await get(manager, `/employees/${eid(c.peerReport)}/blockers?${custom()}`)).status).toBe(404);

    const employee = await signIn(app, { user: c.report.user });
    expect(ids((await get(employee, `/employees?${custom()}`)).body.data.rows)).toEqual([eid(c.report)]);
    const options = (await get(employee, '/options')).body.data;
    expect(options.people.map((p) => p.id)).toEqual([eid(c.report)]);
    // Employees may look but not download (reports.export is off by default).
    expect((await get(employee, `/employees?${custom()}&format=csv`)).status).toBe(403);
  });

  it('keeps inactive people in past periods', async () => {
    await freezeFinishedDays(); // the past is saved while peerReport is still active
    await send(admin, 'patch', `/api/v1/employees/${eid(c.peerReport)}/status`).send({ status: 'INACTIVE' });
    const past = await get(admin, `/daily-compliance?${custom(day(-10), day(-1))}`);
    expect(rowOf(past, c.peerReport)).toMatchObject({ expected: 10, missing: 10, employee: { status: 'INACTIVE' } });
    // Today alone: nothing to count for an inactive person, so they are left out.
    expect(rowOf(await get(admin, '/daily-compliance?period=today'), c.peerReport)).toBeUndefined();
    expect((await get(admin, '/options')).body.data.people.some((p) => p.id === eid(c.peerReport))).toBe(true);
  });

  it('says when daily reporting is not set up', async () => {
    await resetData();
    c = await createCompany();
    admin = await signIn(app, { user: c.admin.user });
    expect((await get(admin, '/daily-compliance')).body.data).toEqual({ setup: false });
  });
});

describe('daily submission register (D-77)', () => {
  async function aFewDays() {
    await freezeFinishedDays(); // day(-10) … day(-1) saved, all missing
    const report = await signIn(app, { user: c.report.user });
    await send(report, 'post', `/api/v1/daily-reports/days/${day(-1)}/submit`).send({ entries: [entry()] }); // late
    await send(report, 'post', `/api/v1/daily-reports/days/${today()}/submit`).send({ entries: [entry()] }); // on time
    await send(admin, 'post', '/api/v1/daily-reports/exceptions').send({
      employeeId: eid(c.report),
      from: day(-3),
      to: day(-3),
      reasonCode: 'SICK',
    });
    await send(admin, 'patch', `/api/v1/employees/${eid(c.peerReport)}/reports-policy`).send({
      dailyRequirementOverride: 'EXEMPT',
    });
    return report;
  }

  it('counts expected, on time, late, missing, excused and exempt days, and the rate', async () => {
    await aFewDays();
    const res = await get(admin, `/daily-compliance?${custom()}`);
    expect(rowOf(res, c.report)).toMatchObject({
      expected: 10,
      submitted: 2,
      onTime: 1,
      late: 1,
      missing: 8,
      excused: 1,
      exempt: 0,
      due: 0,
      rate: 20,
      liveDays: 1, // today is not saved yet
    });
    // Exempted after the days were saved: past days stay missing (4E), only today is optional.
    expect(rowOf(res, c.peerReport)).toMatchObject({ missing: 10, exempt: 1, expected: 10, rate: 0 });
    // Totals are the sums of all rows.
    const { totals, rows } = res.body.data;
    expect(totals.people).toBe(7);
    expect(totals.missing).toBe(rows.reduce((sum, row) => sum + row.missing, 0));
    expect(totals.expected).toBe(rows.reduce((sum, row) => sum + row.expected, 0));
  });

  it('opens the days behind each number (drill-down)', async () => {
    await aFewDays();
    const days = (group) => get(admin, `/daily-compliance/days?${custom()}&employeeId=${eid(c.report)}&group=${group}`);
    const missing = await days('missing');
    expect(missing.body.meta.total).toBe(8);
    expect(missing.body.data.rows.every((row) => row.state === 'MISSING' && row.saved)).toBe(true);
    expect(missing.body.data.rows[0].date > missing.body.data.rows[7].date).toBe(true); // newest first
    const late = (await days('late')).body.data.rows;
    expect(late).toEqual([expect.objectContaining({ date: day(-1), state: 'SUBMITTED_LATE' })]);
    expect((await days('excused')).body.data.rows[0].excuse.reasonCode).toBe('SICK');
  });

  it('sorts on the server and pages stably', async () => {
    await aFewDays();
    const byMissing = (await get(admin, `/daily-compliance?${custom()}&sort=missing&order=asc`)).body.data.rows;
    expect(byMissing[0].employee.id).toBe(eid(c.report)); // fewest missing
    const page1 = await get(admin, `/daily-compliance/days?${custom()}&limit=25&page=1`);
    const page2 = await get(admin, `/daily-compliance/days?${custom()}&limit=25&page=2`);
    expect(page1.body.meta).toMatchObject({ page: 1, limit: 25, total: 77 });
    const seen = new Set([...page1.body.data.rows, ...page2.body.data.rows].map((r) => `${r.employee.id}:${r.date}`));
    expect(seen.size).toBe(50); // no row twice across pages
  });
});

describe('employee work summary (D-78)', () => {
  it('counts tasks from their history, logged minutes and blockers, with drill-downs', async () => {
    const report = await signIn(app, { user: c.report.user });
    const due = new Date(Date.now() - 3600000).toISOString();
    const late = (
      await send(admin, 'post', '/api/v1/tasks').send({
        title: 'Late one',
        assigneeEmployeeId: eid(c.report),
        dueAt: due,
      })
    ).body.data;
    let done = (
      await send(admin, 'post', '/api/v1/tasks').send({ title: 'Done one', assigneeEmployeeId: eid(c.report) })
    ).body.data;
    done = (
      await send(report, 'post', `/api/v1/tasks/${done.id}/transition`).send({
        toStatus: 'IN_PROGRESS',
        rowVersion: done.rowVersion,
      })
    ).body.data;
    await send(report, 'post', `/api/v1/tasks/${done.id}/transition`).send({
      toStatus: 'COMPLETED',
      rowVersion: done.rowVersion,
    });
    // Given to someone else: counts as assigned for both, but only the new assignee has it now.
    const moved = (
      await send(admin, 'post', '/api/v1/tasks').send({ title: 'Moved', assigneeEmployeeId: eid(c.report), dueAt: due })
    ).body.data;
    await send(admin, 'post', `/api/v1/tasks/${moved.id}/assign`).send({
      assigneeEmployeeId: eid(c.indirect),
      rowVersion: moved.rowVersion,
    });

    await send(report, 'post', `/api/v1/daily-reports/days/${day(-1)}/submit`).send({
      entries: [entry({ minutesSpent: 45 })],
      blockers: 'Waiting for the VPN account',
    });
    await send(report, 'post', `/api/v1/daily-reports/days/${today()}/submit`).send({ entries: [entry()] });

    const res = await get(admin, `/employees?${custom()}`);
    expect(rowOf(res, c.report)).toMatchObject({
      assigned: 3,
      completed: 1,
      overdue: 1,
      loggedMinutes: 75,
      blockers: 1,
      submitted: 2,
    });
    expect(rowOf(res, c.indirect)).toMatchObject({ assigned: 1, overdue: 1, loggedMinutes: null }); // Unknown, not 0

    // A period that ended before the tasks existed has none of them.
    const before = await get(admin, `/employees?${custom(day(-10), day(-2))}`);
    expect(rowOf(before, c.report)).toMatchObject({ assigned: 0, completed: 0, overdue: 0 });

    const tasks = (kind) => get(admin, `/employees/${eid(c.report)}/tasks?${custom()}&kind=${kind}`);
    expect((await tasks('overdue')).body.data.rows.map((t) => t.id)).toEqual([late.id]);
    expect((await tasks('assigned')).body.meta.total).toBe(3);

    const manager = await signIn(app, { user: c.manager.user });
    const blockers = (await get(manager, `/employees/${eid(c.report)}/blockers?${custom()}`)).body.data;
    expect(blockers.rows).toEqual([
      expect.objectContaining({ date: day(-1), blockers: 'Waiting for the VPN account' }),
    ]);
  });

  it('only counts tasks the viewer may see', async () => {
    // A task created by peerManager for themself: invisible to the Manager of the other tree.
    const peer = await signIn(app, { user: c.peerManager.user });
    await send(peer, 'post', '/api/v1/tasks').send({ title: 'Private', assigneeEmployeeId: eid(c.peerManager) });
    expect(rowOf(await get(admin, `/employees?${custom()}`), c.peerManager).assigned).toBe(1);
    const manager = await signIn(app, { user: c.manager.user });
    expect(rowOf(await get(manager, `/employees?${custom()}`), c.peerManager)).toBeUndefined();
  });
});

describe('CSV export (D-79)', () => {
  it('downloads exactly the rows of the screen, safely, and records it in the audit log', async () => {
    await Employee.update({ displayName: '=HYPERLINK("http://evil")' }, { where: { id: eid(c.indirect) } });
    const screen = await get(admin, `/daily-compliance?${custom()}`);
    const res = await get(admin, `/daily-compliance?${custom()}&format=csv`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.headers['content-disposition']).toMatch(/daily-submission-register_.*\.csv/);
    const text = res.text;
    expect(text.charCodeAt(0)).toBe(0xfeff);
    const lines = text.trim().split('\r\n');
    expect(lines).toHaveLength(screen.body.meta.total + 1);
    expect(lines[0]).toContain('Compliance %');
    expect(text).toContain(`"'=HYPERLINK(""http://evil"")"`);

    const audit = await AuditLog.findOne({ where: { action: 'REPORT_EXPORTED' } });
    expect(audit).toMatchObject({ resourceType: 'report', resourceId: 'daily_compliance' });
    expect(audit.newValueJson).toMatchObject({ format: 'csv', rows: 7, period: 'custom', from: day(-10), to: today() });
  });

  it('is rate-limited per user', async () => {
    for (let i = 0; i < 5; i += 1) expect((await get(admin, '/employees?format=csv')).status).toBe(200);
    expect((await get(admin, '/employees?format=csv')).status).toBe(429);
    expect((await get(admin, '/employees')).status).toBe(200); // looking is not limited
  });

  it('protects cells and refuses huge downloads', () => {
    expect(csvCell('+1 555')).toBe("'+1 555");
    expect(csvCell(-3)).toBe('-3');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(() => toCsv([{ header: 'x', value: (r) => r }], new Array(100001).fill(1))).toThrow(/most is 100000/);
  });
});
