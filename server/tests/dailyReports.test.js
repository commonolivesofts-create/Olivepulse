import { beforeEach, describe, expect, it } from 'vitest';
import {
  AuditLog,
  DailyReportRevision,
  Employee,
  Role,
  RolePermission,
  Permission,
  Resource,
} from '../src/database/models/index.js';
import { addDays, localDate } from '../src/utils/workTime.js';
import { cutoffFor, dayKind, dayState, editWindowEnd } from '../src/modules/dailyReports/workdays.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

const app = buildApp();
let c;
let admin;
const today = () => localDate(new Date(), 'UTC');
const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];

const setCalendar = (body) =>
  send(admin, 'put', '/api/v1/admin/work-calendar').send({
    timezone: 'UTC',
    workingWeekdays: ALL_DAYS,
    activeFrom: '2026-01-01',
    ...body,
  });
const setPolicy = (body) => send(admin, 'put', '/api/v1/admin/settings/reporting-policy').send(body);
const save = (session, date, body = {}) => send(session, 'put', `/api/v1/daily-reports/days/${date}`).send(body);
const submit = (session, date, body = {}) =>
  send(session, 'post', `/api/v1/daily-reports/days/${date}/submit`).send(body);
const entry = (extra) => ({ workType: 'MEETING', description: 'Weekly planning', minutesSpent: 30, ...extra });

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  // Everyone "joined" long ago, so past dates can be expected.
  await Employee.update({ hiredOn: '2026-01-01' }, { where: {} });
  admin = await signIn(app, { user: c.admin.user });
});

describe('work-day rules (D-47, D-49, D-50)', () => {
  const calendar = {
    timezone: 'Asia/Karachi',
    activeFrom: '2026-01-01',
    workingWeekdays: new Set([1, 2, 3, 4, 5]),
    holidays: new Map([
      ['2026-08-14', { name: 'Independence Day', isWorkingOverride: false }],
      ['2026-08-15', { name: 'Make-up Saturday', isWorkingOverride: true }],
    ]),
  };
  const policy = { cutoffTime: '18:00', graceMinutes: 30, editWindowWorkingDays: 1 };

  it('knows working days, weekends, holidays and working-day overrides', () => {
    expect(dayKind(calendar, '2026-08-13')).toBe('WORKING'); // Thursday
    expect(dayKind(calendar, '2026-08-14')).toBe('HOLIDAY');
    expect(dayKind(calendar, '2026-08-15')).toBe('WORKING'); // Saturday made a working day
    expect(dayKind(calendar, '2026-08-16')).toBe('WEEKEND');
  });

  it('puts the cutoff at the local time plus grace, or at midnight without a cutoff', () => {
    expect(cutoffFor(policy, calendar, '2026-08-13').toISOString()).toBe('2026-08-13T13:30:00.000Z'); // 18:30 PKT
    expect(cutoffFor({ cutoffTime: null }, calendar, '2026-08-13').toISOString()).toBe('2026-08-13T19:00:00.000Z');
  });

  it('ends the edit window after the next working day, skipping weekends and holidays', () => {
    // Thursday 13 Aug → Friday 14 is a holiday, Saturday 15 is a make-up working day → ends at midnight after the 15th.
    expect(editWindowEnd(policy, calendar, '2026-08-13').toISOString()).toBe('2026-08-15T19:00:00.000Z');
    // Friday 21 Aug → Monday 24 Aug.
    expect(editWindowEnd(policy, calendar, '2026-08-21').toISOString()).toBe('2026-08-24T19:00:00.000Z');
    expect(editWindowEnd({ editWindowWorkingDays: 0 }, calendar, '2026-08-21').toISOString()).toBe(
      '2026-08-21T19:00:00.000Z',
    );
  });

  it('marks a required working day as due before the cutoff and missing after it (5.3)', () => {
    const base = { calendar, policy, date: '2026-08-13', start: '2026-01-01', required: true, active: true };
    expect(dayState({ ...base, now: new Date('2026-08-13T10:00:00Z') }).state).toBe('DUE');
    expect(dayState({ ...base, now: new Date('2026-08-13T14:00:00Z') }).state).toBe('MISSING');
    expect(dayState({ ...base, exception: { reasonCode: 'SICK' }, now: new Date('2026-08-20T00:00:00Z') }).state).toBe(
      'EXCUSED',
    );
    expect(dayState({ ...base, required: false, now: new Date('2026-08-20T00:00:00Z') }).state).toBe('NOT_REQUIRED');
    expect(dayState({ ...base, date: '2026-08-16', now: new Date('2026-08-20T00:00:00Z') }).state).toBe('NON_WORKING');
    expect(
      dayState({ ...base, report: { status: 'SUBMITTED', isLate: true }, now: new Date('2026-08-20T00:00:00Z') }),
    ).toMatchObject({ state: 'SUBMITTED_LATE', expected: true });
  });
});

describe('policy and calendar (DAY-001, D-44, D-46)', () => {
  it('is not set up until an Admin saves the calendar', async () => {
    const employee = await signIn(app, { user: c.report.user });
    expect((await employee.agent.get(`/api/v1/daily-reports/days/${today()}`)).body.data).toMatchObject({
      setup: false,
    });
    expect((await save(employee, today(), {})).body.error.code).toBe('CALENDAR_NOT_SET_UP');

    expect((await setCalendar({ timezone: 'Mars/Olympus' })).status).toBe(400);
    expect((await setCalendar({ workingWeekdays: [] })).status).toBe(400);
    const res = await setCalendar({ timezone: 'Asia/Karachi', workingWeekdays: [1, 2, 3, 4, 5] });
    expect(res.body.data).toMatchObject({ timezone: 'Asia/Karachi', workingWeekdays: [1, 2, 3, 4, 5] });
    expect(await AuditLog.count({ where: { action: 'WORK_CALENDAR_CREATED' } })).toBe(1);
  });

  it('saves the reporting policy with history, and only Admins may change it', async () => {
    const res = await setPolicy({ cutoffTime: '18:00', graceMinutes: 30, requireMinutes: true });
    expect(res.body.data).toMatchObject({
      cutoffTime: '18:00',
      graceMinutes: 30,
      requireMinutes: true,
      editWindowWorkingDays: 1,
    });
    const cleared = await setPolicy({ cutoffTime: '' });
    expect(cleared.body.data.cutoffTime).toBeNull();
    const history = await AuditLog.findAll({ where: { action: 'REPORTING_POLICY_CHANGED' }, order: [['id', 'ASC']] });
    expect(history.map((h) => h.newValueJson)).toEqual([
      { cutoffTime: '18:00', graceMinutes: 30, requireMinutes: true },
      { cutoffTime: null },
    ]);
    expect((await setPolicy({ cutoffTime: '25:00' })).status).toBe(400);

    // The policy's history, as the Settings page loads it.
    const audit = await admin.agent.get('/api/v1/admin/audit?resourceType=setting&resourceId=reporting_policy');
    expect(audit.status).toBe(200);
    expect(audit.body.meta.total).toBe(2);

    const manager = await signIn(app, { user: c.manager.user });
    expect(
      (await send(manager, 'put', '/api/v1/admin/settings/reporting-policy').send({ graceMinutes: 5 })).status,
    ).toBe(403);
    expect((await send(manager, 'put', '/api/v1/admin/work-calendar').send({})).status).toBe(403);
  });
});

describe('my daily report (DAY-004 … DAY-006)', () => {
  beforeEach(async () => {
    await setCalendar({});
  });

  it('saves a draft, refuses an empty or incomplete submission, then submits on time', async () => {
    const employee = await signIn(app, { user: c.report.user });
    const draft = await save(employee, today(), { summary: 'Started the copy', entries: [entry({ description: '' })] });
    expect(draft.status).toBe(200);
    expect(draft.body.data).toMatchObject({
      state: 'DUE',
      report: { status: 'DRAFT' },
      can: { edit: true, submit: true },
    });
    const updatedAt = draft.body.data.report.updatedAt;

    const empty = await submit(employee, today(), { updatedAt, entries: [] });
    expect(empty.body.error.details[0].field).toBe('entries');
    const noDescription = await submit(employee, today(), { updatedAt, entries: [entry({ description: ' ' })] });
    expect(noDescription.body.error.details[0].field).toBe('entries.0.description');
    const noReason = await submit(employee, today(), { updatedAt, noWork: true });
    expect(noReason.body.error.details[0].field).toBe('noWorkReason');
    const both = await submit(employee, today(), { updatedAt, noWork: true, noWorkReason: 'Sick', entries: [entry()] });
    expect(both.body.error.details[0].field).toBe('noWork');
    const tooLong = await submit(employee, today(), {
      updatedAt,
      entries: [entry({ minutesSpent: 1000 }), entry({ minutesSpent: 500 })],
    });
    expect(tooLong.body.error.details[0].field).toBe('entries');

    const done = await submit(employee, today(), { updatedAt, summary: 'Copy done', entries: [entry()] });
    expect(done.status).toBe(200);
    expect(done.body.message).toBe('Report submitted.');
    expect(done.body.data).toMatchObject({
      state: 'SUBMITTED',
      report: {
        status: 'SUBMITTED',
        isLate: false,
        totalMinutes: 30,
        entries: [expect.objectContaining({ workType: 'MEETING' })],
      },
      can: { edit: true, submit: false },
    });
    expect(await AuditLog.count({ where: { action: 'DAILY_REPORT_SUBMITTED' } })).toBe(1);
  });

  it('accepts "no work" with a reason, and requires time spent when the policy says so', async () => {
    await setPolicy({ requireMinutes: true });
    const employee = await signIn(app, { user: c.report.user });
    const yesterday = addDays(today(), -1);
    const noMinutes = await submit(employee, yesterday, { entries: [entry({ minutesSpent: null })] });
    expect(noMinutes.body.error.details[0].field).toBe('entries.0.minutesSpent');
    const noWork = await submit(employee, yesterday, {
      noWork: true,
      noWorkReason: 'Waiting for access to the system',
    });
    expect(noWork.body.data.report).toMatchObject({ noWork: true, entries: [] });
    // Backfilled yesterday: after midnight, so late (D-49).
    expect(noWork.body.data.report.isLate).toBe(true);
    expect(noWork.body.message).toBe('Report submitted (late).');
  });

  it('links task entries to the task and its project, and refuses tasks the employee cannot see', async () => {
    const project = (
      await send(admin, 'post', '/api/v1/projects').send({
        name: 'Website',
        ownerEmployeeId: Number(c.manager.employee.id),
      })
    ).body.data;
    await send(admin, 'post', `/api/v1/projects/${project.id}/members`).send({
      employeeId: Number(c.report.employee.id),
    });
    const mine = (
      await send(admin, 'post', '/api/v1/tasks').send({
        title: 'Write copy',
        projectId: project.id,
        assigneeEmployeeId: Number(c.report.employee.id),
      })
    ).body.data;
    const hidden = (
      await send(admin, 'post', '/api/v1/tasks').send({
        title: 'Secret',
        assigneeEmployeeId: Number(c.peerReport.employee.id),
      })
    ).body.data;

    const employee = await signIn(app, { user: c.report.user });
    const options = (await employee.agent.get('/api/v1/daily-reports/task-options')).body.data;
    expect(options.map((t) => t.id)).toEqual([mine.id]);

    const refused = await save(employee, today(), { entries: [entry({ workType: 'TASK', taskId: hidden.id })] });
    expect(refused.body.error.details[0].field).toBe('entries.0.taskId');
    const ok = await submit(employee, today(), { entries: [entry({ workType: 'TASK', taskId: mine.id })] });
    expect(ok.body.data.report.entries[0]).toMatchObject({
      task: { id: mine.id, taskNo: mine.taskNo },
      project: { id: project.id },
    });
    // Reporting work does not change the task (TSK-006).
    expect((await employee.agent.get(`/api/v1/tasks/${mine.id}`)).body.data.status).toBe('TODO');
  });

  it('refuses future dates and dates before the reporting start', async () => {
    const employee = await signIn(app, { user: c.report.user });
    expect((await save(employee, addDays(today(), 1), {})).body.error.details[0].field).toBe('date');
    expect((await save(employee, '2025-12-31', {})).body.error.details[0].field).toBe('date');
    expect((await save(employee, '2026-02-30', {})).status).toBe(400);
  });

  it('keeps a revision of every edit after submission, detects other tabs and locks after the window', async () => {
    const employee = await signIn(app, { user: c.report.user });
    const first = (await submit(employee, today(), { entries: [entry()] })).body.data.report;

    const edited = await save(employee, today(), {
      updatedAt: first.updatedAt,
      entries: [entry({ description: 'Weekly planning and estimates', minutesSpent: 45 })],
      changeReason: 'Forgot the estimates',
    });
    expect(edited.body.message).toBe('Changes saved.');
    const revisions = await DailyReportRevision.findAll({ where: { dailyReportId: first.id } });
    expect(revisions).toHaveLength(1);
    expect(revisions[0].beforeJson.entries[0].minutesSpent).toBe(30);
    expect(revisions[0].afterJson.entries[0].minutesSpent).toBe(45);

    const stale = await save(employee, today(), { updatedAt: first.updatedAt, entries: [entry()] });
    expect(stale.body.error.code).toBe('REPORT_CHANGED');
    expect((await save(employee, today(), { entries: [entry()] })).body.error.code).toBe('REPORT_CHANGED');

    const detail = (await employee.agent.get(`/api/v1/daily-reports/${first.id}`)).body.data;
    expect(detail.revisions[0]).toMatchObject({ revisionNo: 1, changeReason: 'Forgot the estimates' });

    // With a window of 0 working days, a report for an earlier day is locked once submitted.
    await setPolicy({ editWindowWorkingDays: 0 });
    const old = addDays(today(), -3);
    const backfill = (await submit(employee, old, { entries: [entry()] })).body.data;
    expect(backfill.can.edit).toBe(false);
    const locked = await save(employee, old, { updatedAt: backfill.report.updatedAt, entries: [entry()] });
    expect(locked.body.error.code).toBe('REPORT_LOCKED');

    // Nobody else can open my report (4B adds managers in scope).
    const peer = await signIn(app, { user: c.peerReport.user });
    expect((await peer.agent.get(`/api/v1/daily-reports/${first.id}`)).status).toBe(404);
  });
});

describe('my days and excused days (DAY-007, D-47, D-51)', () => {
  it('lists missing, excused, non-working and submitted days', async () => {
    await setCalendar({ workingWeekdays: [1, 2, 3, 4, 5] });
    const employee = await signIn(app, { user: c.report.user });
    // The most recent past working day that is at least two days ago.
    let missingDay = addDays(today(), -2);
    while ([0, 6].includes(new Date(`${missingDay}T00:00:00Z`).getUTCDay())) missingDay = addDays(missingDay, -1);
    let excusedDay = addDays(missingDay, -1);
    while ([0, 6].includes(new Date(`${excusedDay}T00:00:00Z`).getUTCDay())) excusedDay = addDays(excusedDay, -1);

    const excused = await send(admin, 'post', '/api/v1/daily-reports/exceptions').send({
      employeeId: Number(c.report.employee.id),
      from: excusedDay,
      to: excusedDay,
      reasonCode: 'SICK',
    });
    expect(excused.body.data).toMatchObject({ created: 1 });

    const days = (await employee.agent.get('/api/v1/daily-reports/days')).body.data;
    const byDate = Object.fromEntries(days.days.map((d) => [d.date, d]));
    expect(days.days).toHaveLength(30);
    expect(byDate[missingDay].state).toBe('MISSING');
    expect(byDate[excusedDay]).toMatchObject({ state: 'EXCUSED', excuse: { reasonCode: 'SICK' } });
    expect(days.days.some((d) => d.state === 'NON_WORKING')).toBe(true);

    // An exempt employee is never missing.
    await send(admin, 'patch', `/api/v1/employees/${c.report.employee.id}/reports-policy`).send({
      dailyRequirementOverride: 'EXEMPT',
    });
    const exempt = (await employee.agent.get('/api/v1/daily-reports/days')).body.data;
    expect(exempt.summary.missing).toBe(0);
  });

  it('excuses only working days, skips days already excused, and limits Managers to their team', async () => {
    await setCalendar({ workingWeekdays: [1, 2, 3, 4, 5] });
    const body = {
      employeeId: Number(c.report.employee.id),
      from: '2026-09-07',
      to: '2026-09-13',
      reasonCode: 'LEAVE',
    };
    const first = await send(admin, 'post', '/api/v1/daily-reports/exceptions').send(body);
    expect(first.body.data).toEqual({ created: 5, skipped: 0, workingDays: 5 }); // Mon–Fri only
    const again = await send(admin, 'post', '/api/v1/daily-reports/exceptions').send(body);
    expect(again.body.data).toMatchObject({ created: 0, skipped: 5 });
    expect(again.body.message).toBe('These days were already excused.');

    const manager = await signIn(app, { user: c.manager.user });
    expect((await send(manager, 'post', '/api/v1/daily-reports/exceptions').send(body)).status).toBe(403);

    // Grant the permission to Managers (G): own team only, never themselves.
    const resource = await Resource.findOne({ where: { code: 'daily_reports' } });
    const permission = await Permission.findOne({
      where: { resourceId: resource.id, actionCode: 'manage_exceptions' },
    });
    const role = await Role.findOne({ where: { code: 'MANAGER' } });
    await RolePermission.create({ roleId: role.id, permissionId: permission.id });
    const granted = await signIn(app, { user: c.manager.user });
    const peer = await send(granted, 'post', '/api/v1/daily-reports/exceptions').send({
      ...body,
      employeeId: Number(c.peerReport.employee.id),
    });
    expect(peer.status).toBe(400);
    const self = await send(granted, 'post', '/api/v1/daily-reports/exceptions').send({
      ...body,
      employeeId: Number(c.manager.employee.id),
    });
    expect(self.status).toBe(400);
    const list = (await granted.agent.get('/api/v1/daily-reports/exceptions')).body;
    expect(list.meta.total).toBe(5);

    const removed = await send(admin, 'delete', `/api/v1/daily-reports/exceptions/${list.data[0].id}`);
    expect(removed.status).toBe(200);
    expect(await AuditLog.count({ where: { action: ['DAYS_EXCUSED', 'EXCUSED_DAY_REMOVED'] } })).toBe(2);
  });
});
