import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, Employee } from '../src/database/models/index.js';
import { addDays, localDate } from '../src/utils/workTime.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

const app = buildApp();
let c;
let admin;
const today = () => localDate(new Date(), 'UTC');
const yesterday = () => addDays(today(), -1);
const eid = (person) => Number(person.employee.id);
const entry = (extra) => ({ workType: 'MEETING', description: 'Planning', minutesSpent: 30, ...extra });
const submit = (session, date, body = {}) =>
  send(session, 'post', `/api/v1/daily-reports/days/${date}/submit`).send({ entries: [entry()], ...body });
const ids = (rows) => rows.map((row) => row.employee.id).sort();

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  await Employee.update({ hiredOn: '2026-01-01' }, { where: {} });
  admin = await signIn(app, { user: c.admin.user });
  await send(admin, 'put', '/api/v1/admin/work-calendar').send({
    timezone: 'UTC',
    workingWeekdays: [1, 2, 3, 4, 5, 6, 7],
    activeFrom: '2026-01-01',
  });
});

/** Yesterday: report submitted (late, a backfill), indirect only a draft, subManager excused. */
async function yesterdaysDay() {
  const report = await signIn(app, { user: c.report.user });
  const submitted = (await submit(report, yesterday())).body.data.report;
  const indirect = await signIn(app, { user: c.indirect.user });
  const draft = (await send(indirect, 'put', `/api/v1/daily-reports/days/${yesterday()}`).send({ entries: [entry()] }))
    .body.data.report;
  await send(admin, 'post', '/api/v1/daily-reports/exceptions').send({
    employeeId: eid(c.subManager),
    from: yesterday(),
    to: yesterday(),
    reasonCode: 'TRAINING',
  });
  return { submitted, draft, reportSession: report };
}

describe('team monitor (D-53, D-56)', () => {
  it('shows a Manager their reporting tree for one day, never themselves, with drafts hidden', async () => {
    await yesterdaysDay();
    const manager = await signIn(app, { user: c.manager.user });
    const res = await manager.agent.get(`/api/v1/daily-reports/team/day?date=${yesterday()}`);
    expect(res.status).toBe(200);
    const { rows, summary } = res.body.data;
    expect(ids(rows)).toEqual([eid(c.report), eid(c.subManager), eid(c.indirect)].sort());
    expect(summary).toMatchObject({ people: 3, expected: 2, submitted: 1, late: 1, missing: 1, excused: 1 });
    expect(rows[0]).toMatchObject({ state: 'MISSING', report: null }); // most urgent first; the draft is hidden
    const byId = Object.fromEntries(rows.map((row) => [row.employee.id, row]));
    expect(byId[eid(c.report)].report).toMatchObject({ entries: 1, minutes: 30, isLate: true });
    expect(byId[eid(c.subManager)].excuse.reasonCode).toBe('TRAINING');
    expect(byId[eid(c.indirect)].employee.manager.id).toBe(eid(c.subManager));

    const missingOnly = (await manager.agent.get(`/api/v1/daily-reports/team/day?date=${yesterday()}&state=MISSING`))
      .body.data.rows;
    expect(ids(missingOnly)).toEqual([eid(c.indirect)]);

    // Admins see every active employee except themselves.
    const all = (await admin.agent.get(`/api/v1/daily-reports/team/day?date=${yesterday()}`)).body.data;
    expect(all.summary.people).toBe(6);

    const employee = await signIn(app, { user: c.report.user });
    expect((await employee.agent.get('/api/v1/daily-reports/team/day')).status).toBe(403);
    expect((await manager.agent.get(`/api/v1/daily-reports/team/day?date=${addDays(today(), 1)}`)).status).toBe(400);
  });

  it('counts a period per person and searches by name', async () => {
    await yesterdaysDay();
    const manager = await signIn(app, { user: c.manager.user });
    const period = (await manager.agent.get('/api/v1/daily-reports/team/period')).body.data;
    expect(period.rows).toHaveLength(3);
    expect(period.from).toBe(addDays(today(), -6));
    const indirectRow = period.rows.find((row) => row.employee.id === eid(c.indirect));
    expect(indirectRow.missing).toBeGreaterThanOrEqual(6); // 6 past days, today still due
    expect(period.rows[0].missing).toBeGreaterThanOrEqual(period.rows[2].missing); // most missing first

    const name = c.indirect.employee.displayName;
    const found = (await manager.agent.get(`/api/v1/daily-reports/team/period?q=${encodeURIComponent(name)}`)).body
      .data;
    expect(ids(found.rows)).toEqual([eid(c.indirect)]);
    expect((await manager.agent.get(`/api/v1/daily-reports/team/period?from=2026-01-01`)).status).toBe(400); // > 31 days

    const summary = (await manager.agent.get('/api/v1/daily-reports/team/summary')).body.data;
    expect(summary.todaySummary.people).toBe(3);
    expect(summary.week.missing).toBe(period.summary.missing);
  });

  it("opens one person's days only inside the tree", async () => {
    const manager = await signIn(app, { user: c.manager.user });
    const res = await manager.agent.get(`/api/v1/daily-reports/people/${eid(c.indirect)}/days`);
    expect(res.status).toBe(200);
    expect(res.body.data.days).toHaveLength(30);
    expect((await manager.agent.get(`/api/v1/daily-reports/people/${eid(c.peerReport)}/days`)).status).toBe(404);
    expect((await manager.agent.get(`/api/v1/daily-reports/people/${eid(c.manager)}/days`)).status).toBe(404);
  });
});

describe("reading others' reports (D-54)", () => {
  it('lets Managers read submitted reports in their tree only; drafts stay private', async () => {
    const { submitted, draft } = await yesterdaysDay();
    const manager = await signIn(app, { user: c.manager.user });
    const res = await manager.agent.get(`/api/v1/daily-reports/${submitted.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ mine: false, employee: { id: eid(c.report) }, can: { correct: false } });
    expect((await manager.agent.get(`/api/v1/daily-reports/${draft.id}`)).status).toBe(404);

    const peerManager = await signIn(app, { user: c.peerManager.user });
    expect((await peerManager.agent.get(`/api/v1/daily-reports/${submitted.id}`)).status).toBe(404);
    const otherEmployee = await signIn(app, { user: c.indirect.user });
    expect((await otherEmployee.agent.get(`/api/v1/daily-reports/${submitted.id}`)).status).toBe(404);
  });
});

describe('Admin correction (D-55)', () => {
  it('needs a reason, keeps the submission time and late flag, and is shown as a correction', async () => {
    const { submitted, draft, reportSession } = await yesterdaysDay();
    const body = { updatedAt: submitted.updatedAt, entries: [entry({ minutesSpent: 90 })] };

    const manager = await signIn(app, { user: c.manager.user });
    expect((await send(manager, 'patch', `/api/v1/daily-reports/${submitted.id}/correct`).send(body)).status).toBe(403);
    const noReason = await send(admin, 'patch', `/api/v1/daily-reports/${submitted.id}/correct`).send(body);
    expect(noReason.body.error.details[0].field).toBe('changeReason');

    const corrected = await send(admin, 'patch', `/api/v1/daily-reports/${submitted.id}/correct`).send({
      ...body,
      changeReason: 'Time was entered as 30 by mistake',
    });
    expect(corrected.status).toBe(200);
    expect(corrected.body.data).toMatchObject({
      totalMinutes: 90,
      isLate: true,
      submittedAt: submitted.submittedAt,
      revisions: [expect.objectContaining({ correction: true, changeReason: 'Time was entered as 30 by mistake' })],
    });
    expect(await AuditLog.count({ where: { action: 'DAILY_REPORT_CORRECTED' } })).toBe(1);

    // The author sees the correction on their own report.
    const own = (await reportSession.agent.get(`/api/v1/daily-reports/${submitted.id}`)).body.data;
    expect(own.revisions[0]).toMatchObject({ correction: true });

    const stale = await send(admin, 'patch', `/api/v1/daily-reports/${submitted.id}/correct`).send({
      ...body,
      changeReason: 'Again',
    });
    expect(stale.body.error.code).toBe('REPORT_CHANGED');
    const notSubmitted = await send(admin, 'patch', `/api/v1/daily-reports/${draft.id}/correct`).send({
      updatedAt: draft.updatedAt,
      entries: [entry()],
      changeReason: 'x',
    });
    expect(notSubmitted.body.error.code).toBe('NOT_FOUND'); // drafts are private, even from Admins (D-54)
  });

  it("checks task entries against the author's tasks", async () => {
    const { submitted } = await yesterdaysDay();
    const mine = (
      await send(admin, 'post', '/api/v1/tasks').send({ title: 'Write copy', assigneeEmployeeId: eid(c.report) })
    ).body.data;
    const other = (
      await send(admin, 'post', '/api/v1/tasks').send({ title: 'Secret', assigneeEmployeeId: eid(c.peerReport) })
    ).body.data;
    const options = (await admin.agent.get(`/api/v1/daily-reports/${submitted.id}/task-options`)).body.data;
    expect(options.map((t) => t.id)).toEqual([mine.id]);

    const refused = await send(admin, 'patch', `/api/v1/daily-reports/${submitted.id}/correct`).send({
      updatedAt: submitted.updatedAt,
      entries: [entry({ workType: 'TASK', taskId: other.id })],
      changeReason: 'Link the task',
    });
    expect(refused.body.error.details[0].field).toBe('entries.0.taskId');
  });
});
