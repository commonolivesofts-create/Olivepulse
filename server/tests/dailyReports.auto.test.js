import { beforeEach, describe, expect, it } from 'vitest';
import { DailyReport, DailyReportEntry, DailyReportException, Employee, Task } from '../src/database/models/index.js';
import { runAutoReports } from '../src/jobs/autoReports.js';
import {
  buildAutoEntries,
  capDay,
  estimateShare,
  pickTasks,
  splitMinutes,
  taskWorkDays,
} from '../src/modules/dailyReports/autofill.js';
import { addDays, localDate } from '../src/utils/workTime.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Auto-fill at the auto-fill time and auto-submit at the cutoff (D-142 … D-147). */

// Thu 2026-11-19 → Mon 2026-11-23, Mon–Fri calendar.
const weekdays = { timezone: 'UTC', workingWeekdays: new Set([1, 2, 3, 4, 5]), holidays: new Map() };
const task = (over) => ({
  id: 1,
  title: 'Build login',
  status: 'IN_PROGRESS',
  startOn: '2026-11-19',
  dueAt: new Date('2026-11-23T17:00:00Z'),
  estimatedMinutes: 24 * 60,
  createdAt: new Date('2026-11-18T09:00:00Z'),
  completedAt: null,
  ...over,
});

describe('splitting a task over its days (D-145)', () => {
  it('skips the weekend and spreads the estimate evenly', () => {
    const days = taskWorkDays(task(), weekdays, new Set());
    expect(days).toEqual(['2026-11-19', '2026-11-20', '2026-11-23']);
    expect(days.map((d) => splitMinutes(task(), d, days))).toEqual([480, 480, 480]);
  });

  it('puts the leftover minutes on the last day', () => {
    const t = task({ estimatedMinutes: 100 });
    const days = taskWorkDays(t, weekdays, new Set());
    expect(days.map((d) => splitMinutes(t, d, days))).toEqual([33, 33, 34]);
  });

  it('skips excused days and holidays', () => {
    const calendar = { ...weekdays, holidays: new Map([['2026-11-20', { name: 'X', isWorkingOverride: false }]]) };
    expect(taskWorkDays(task(), calendar, new Set(['2026-11-23']))).toEqual(['2026-11-19']);
  });

  it('is Unknown (null, never 0) without an estimate or outside the planned days', () => {
    const days = taskWorkDays(task(), weekdays, new Set());
    expect(splitMinutes(task({ estimatedMinutes: null }), '2026-11-19', days)).toBeNull();
    expect(splitMinutes(task(), '2026-11-24', days)).toBeNull();
  });

  it('uses one day when there is no due date', () => {
    expect(taskWorkDays(task({ dueAt: null }), weekdays, new Set())).toEqual(['2026-11-19']);
  });
});

describe('choosing tasks (D-143)', () => {
  const date = '2026-11-20';
  const ids = (tasks) => pickTasks(tasks, date, 'UTC').map((t) => t.id);
  it('takes in-progress, blocked, completed-today and created-today tasks only', () => {
    const tasks = [
      task({ id: 1 }),
      task({ id: 2, status: 'BLOCKED' }),
      task({ id: 3, status: 'COMPLETED', completedAt: new Date('2026-11-20T15:00:00Z') }),
      task({ id: 4, status: 'COMPLETED', completedAt: new Date('2026-11-19T15:00:00Z') }),
      task({ id: 5, status: 'TODO', startOn: null, createdAt: new Date('2026-11-20T08:00:00Z') }),
      task({ id: 6, status: 'TODO' }), // old and not started
      task({ id: 7, status: 'CANCELLED' }),
      task({ id: 8, status: 'PENDING_APPROVAL', createdAt: new Date('2026-11-20T08:00:00Z') }),
      task({ id: 9, startOn: '2026-11-21' }), // starts later
    ];
    expect(ids(tasks)).toEqual([1, 2, 3, 5]);
  });

  it('marks overdue tasks with unknown time and lists blockers', () => {
    const { entries, blockers } = buildAutoEntries({
      tasks: [
        task({ id: 1, dueAt: new Date('2026-11-19T17:00:00Z') }),
        task({ id: 2, status: 'BLOCKED', blockedReason: 'Waiting for API keys' }),
      ],
      date,
      calendar: weekdays,
      excused: new Set(),
    });
    // Overdue: no days left for the estimate, no history → a share of what is left of the 8-hour day. The blocked
    // task takes 12 h of its estimate (24 h over Fri and Mon), so only the 15-minute minimum is left.
    expect(entries[0]).toMatchObject({
      minutesSpent: 15,
      progressNote: 'In progress — overdue since 2026-11-19 — time estimated',
    });
    expect(blockers).toEqual(['Build login: Waiting for API keys']);
  });

  it('calculates time: remaining estimate, then the average of earlier days, then a share of the workday', () => {
    const base = { title: 'T', startOn: '2026-11-19', dueAt: new Date('2026-11-23T17:00:00Z') };
    // 20 h estimate, 5 h already reported, 2 working days left from Fri (Fri, Mon) → 7.5 h.
    expect(estimateShare(task({ ...base, estimatedMinutes: 1200 }), date, weekdays, new Set(), { minutes: 300 })).toBe(
      450,
    );
    const { entries } = buildAutoEntries({
      tasks: [task({ id: 1, ...base, estimatedMinutes: null }), task({ id: 2, ...base, estimatedMinutes: null })],
      date,
      calendar: weekdays,
      excused: new Set(),
      history: new Map([[1, { minutes: 600, days: 2 }]]), // 10 h over 2 days → 5 h
      workdayMinutes: 480,
    });
    expect(entries.map((e) => e.minutesSpent)).toEqual([300, 180]); // the rest of the 8 h day
  });

  it('shortens the time when the day goes over 24 hours', () => {
    const capped = capDay([
      { minutesSpent: 1000, progressNote: 'x' },
      { minutesSpent: 1000, progressNote: 'y' },
    ]);
    expect(capped.reduce((s, e) => s + e.minutesSpent, 0)).toBeLessThanOrEqual(1440);
  });
});

describe('the worker job', () => {
  const app = buildApp();
  let c;
  let admin;
  const today = localDate(new Date(), 'UTC');
  const at = (time) => new Date(`${today}T${time}:00Z`);
  const me = () => Number(c.report.employee.id);
  const reportOf = (employeeId = me()) =>
    DailyReport.findOne({
      where: { employeeId, workDate: today },
      include: [{ model: DailyReportEntry, as: 'entries' }],
    });

  beforeEach(async () => {
    await resetData();
    c = await createCompany();
    await Employee.update({ hiredOn: addDays(today, -30) }, { where: {} });
    admin = await signIn(app, { user: c.admin.user });
    await send(admin, 'put', '/api/v1/admin/work-calendar').send({
      timezone: 'UTC',
      workingWeekdays: [1, 2, 3, 4, 5, 6, 7],
      activeFrom: addDays(today, -30),
    });
    await send(admin, 'put', '/api/v1/admin/settings/reporting-policy').send({
      cutoffTime: '20:00',
      autofillTime: '19:30',
    });
    await Task.create({
      taskNo: 'TSK-1',
      title: 'Build login',
      status: 'IN_PROGRESS',
      startOn: today,
      dueAt: at('17:00'),
      estimatedMinutes: 120,
      creatorUserId: c.admin.user.id,
      assigneeEmployeeId: me(),
    });
  });

  it('does nothing before the auto-fill time', async () => {
    expect(await runAutoReports({ now: at('19:00') })).toEqual({ filled: 0, submitted: 0 });
    expect(await reportOf()).toBeNull();
  });

  it('fills at 19:30 once, then submits at 20:00 as AUTO and on time; no tasks = still Missing', async () => {
    expect((await runAutoReports({ now: at('19:31') })).filled).toBe(1);
    const draft = await reportOf();
    expect(draft).toMatchObject({ status: 'DRAFT' });
    expect(draft.entries).toHaveLength(1);
    expect(draft.entries[0]).toMatchObject({ source: 'AUTO', minutesSpent: 120, description: 'Build login' });

    // A second round does not fill again.
    expect((await runAutoReports({ now: at('19:40') })).filled).toBe(0);

    expect((await runAutoReports({ now: at('20:01') })).submitted).toBe(1);
    expect(await reportOf()).toMatchObject({ status: 'SUBMITTED', submitSource: 'AUTO', isLate: false });
    expect((await reportOf()).submittedAt.toISOString()).toBe(at('20:00').toISOString());

    // An employee without tasks gets no report: the day stays Missing.
    expect(await reportOf(Number(c.peerReport.employee.id))).toBeNull();
  });

  it('keeps what the employee wrote and does not submit an excused day', async () => {
    const me2 = await signIn(app, { user: c.report.user });
    await send(me2, 'put', `/api/v1/daily-reports/days/${today}`).send({
      entries: [{ workType: 'MEETING', description: 'Standup', minutesSpent: 15 }],
    });
    await runAutoReports({ now: at('19:31') });
    const draft = await reportOf();
    expect(draft.entries.map((e) => [e.workType, e.source]).sort()).toEqual([
      ['MEETING', 'MANUAL'],
      ['TASK', 'AUTO'],
    ]);

    await DailyReportException.create({
      employeeId: Number(c.peerReport.employee.id),
      workDate: today,
      reasonCode: 'LEAVE',
      approvedByUserId: c.admin.user.id,
    });
    await Task.create({
      taskNo: 'TSK-2',
      title: 'On leave task',
      status: 'IN_PROGRESS',
      creatorUserId: c.admin.user.id,
      assigneeEmployeeId: c.peerReport.employee.id,
    });
    await runAutoReports({ now: at('19:32') });
    expect(await reportOf(Number(c.peerReport.employee.id))).toBeNull();
  });

  it('an edited auto line becomes MANUAL', async () => {
    await runAutoReports({ now: at('19:31') });
    const me2 = await signIn(app, { user: c.report.user });
    const day = (await me2.agent.get(`/api/v1/daily-reports/days/${today}`)).body.data;
    expect(day.report.entrySources).toEqual(['AUTO']);
    const entry = day.report.entries[0];
    const saved = await send(me2, 'put', `/api/v1/daily-reports/days/${today}`).send({
      updatedAt: day.report.updatedAt,
      entries: [{ workType: 'TASK', taskId: entry.task.id, description: entry.description, minutesSpent: 90 }],
    });
    expect(saved.body.data.report.entrySources).toEqual(['MANUAL']);
  });

  it('refuses an auto-fill time after the deadline', async () => {
    const res = await send(admin, 'put', '/api/v1/admin/settings/reporting-policy').send({ autofillTime: '20:30' });
    expect(res.status).toBe(400);
  });
});
