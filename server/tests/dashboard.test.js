import { beforeEach, describe, expect, it } from 'vitest';
import { Employee } from '../src/database/models/index.js';
import { freezeFinishedDays } from '../src/modules/dailyReports/freeze.service.js';
import { lastWeeks } from '../src/modules/reports/dashboard.js';
import { addDays, localDate, weekdayIso } from '../src/utils/workTime.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/**
 * Stage 5C dashboards (D-86): each number must equal the report it links to, with the same filters and the
 * same scope (AC-12, MET-02).
 */
const app = buildApp();
let c;
let admin;
const today = () => localDate(new Date(), 'UTC');
const eid = (person) => Number(person.employee.id);
const HOUR = 3600000;
const get = async (session, url) => (await session.agent.get(`/api/v1/reports${url}`)).body;

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  await Employee.update({ hiredOn: addDays(today(), -90) }, { where: {} });
  admin = await signIn(app, { user: c.admin.user });
  await send(admin, 'put', '/api/v1/admin/work-calendar').send({
    timezone: 'UTC',
    workingWeekdays: [1, 2, 3, 4, 5],
    activeFrom: addDays(today(), -60),
  });
});

/** A little real work: tasks in several states, a project, and some daily updates. */
async function someWork() {
  const report = await signIn(app, { user: c.report.user });
  const task = async (session, body) =>
    (await send(session, 'post', '/api/v1/tasks').send({ title: 'Task', ...body })).body.data;
  const move = async (session, t, toStatus, reason) =>
    (
      await send(session, 'post', `/api/v1/tasks/${t.id}/transition`).send({
        toStatus,
        rowVersion: t.rowVersion,
        reason,
      })
    ).body.data;
  const project = (await send(admin, 'post', '/api/v1/projects').send({ name: 'Intranet' })).body.data;
  await send(admin, 'post', `/api/v1/projects/${project.id}/members`).send({ employeeId: eid(c.report) });

  let done = await task(admin, { assigneeEmployeeId: eid(c.report), projectId: project.id });
  done = await move(report, done, 'IN_PROGRESS');
  await move(report, done, 'COMPLETED');
  await task(admin, {
    assigneeEmployeeId: eid(c.report),
    priority: 'CRITICAL',
    dueAt: new Date(Date.now() - HOUR).toISOString(),
  });
  await task(admin, {
    assigneeEmployeeId: eid(c.indirect),
    priority: 'LOW',
    dueAt: new Date(Date.now() - 2 * HOUR).toISOString(),
  });
  const blocked = await task(admin, { assigneeEmployeeId: eid(c.peerReport) });
  await move(admin, blocked, 'BLOCKED', 'Waiting');
  await send(report, 'post', `/api/v1/daily-reports/days/${today()}/submit`).send({
    entries: [{ workType: 'MEETING', description: 'Planning', minutesSpent: 30 }],
  });
  await freezeFinishedDays();
  return { project };
}

describe('weeks for the trends', () => {
  it('are 8 Monday-to-Sunday weeks, the last one ending today', () => {
    const weeks = lastWeeks('2026-10-17'); // a Saturday
    expect(weeks).toHaveLength(8);
    expect(weeks.at(-1)).toEqual({ from: '2026-10-12', to: '2026-10-17' });
    expect(weeks[0]).toEqual({ from: '2026-08-24', to: '2026-08-30' });
    expect(weeks.every((w) => weekdayIso(w.from) === 1)).toBe(true);
  });
});

describe('throughput for the Task Operations dashboard (Stage 21B)', () => {
  it('counts tasks created, completed and completed on time per week for 12 weeks', async () => {
    await someWork(); // 4 tasks created this week, 1 completed without a due date
    const report = await signIn(app, { user: c.report.user });
    const finish = async (dueAt) => {
      let t = (
        await send(admin, 'post', '/api/v1/tasks').send({ title: 'Due', assigneeEmployeeId: eid(c.report), dueAt })
      ).body.data;
      for (const toStatus of ['IN_PROGRESS', 'COMPLETED']) {
        t = (
          await send(report, 'post', `/api/v1/tasks/${t.id}/transition`).send({ toStatus, rowVersion: t.rowVersion })
        ).body.data;
      }
    };
    await finish(new Date(Date.now() + 24 * HOUR).toISOString()); // on time
    await finish(new Date(Date.now() - HOUR).toISOString()); // late

    const { data } = await get(admin, '/dashboard');
    expect(data.throughput).toHaveLength(12);
    expect(data.throughput.at(-1)).toMatchObject({ to: today(), created: 6, completed: 3, withDue: 2, onTime: 1 });
    expect(data.throughput.slice(0, -1).every((w) => w.created === 0 && w.completed === 0)).toBe(true);

    // Only people who see others get it (like the task overview)
    const employee = await signIn(app, { user: c.indirect.user });
    expect((await get(employee, '/dashboard')).data.throughput).toBeNull();
  });
});

describe('dashboard numbers equal their reports (D-86, AC-12)', () => {
  async function reconcile(session) {
    const { data } = await get(session, '/dashboard');
    expect(data.setup).toBe(true);
    for (const week of data.trends) {
      const range = `period=custom&from=${week.from}&to=${week.to}`;
      const register = await get(session, `/daily-compliance?${range}`);
      const summary = await get(session, `/employees?${range}`);
      expect(week.rate).toBe(register.data.totals.rate);
      expect(week.expected).toBe(register.data.totals.expected);
      expect(week.completed).toBe(summary.data.totals.completed);
    }
    const projects = await get(session, '/projects');
    expect(data.projects.total).toBe(projects.data.totals.projects);
    if (data.tasks) {
      for (const [status, count] of Object.entries(data.tasks.byStatus)) {
        expect((await get(session, `/tasks?status=${status}&when=any`)).meta.total).toBe(count);
      }
      expect((await get(session, '/tasks?due=overdue&when=any')).meta.total).toBe(data.tasks.overdue);
      expect((await get(session, '/tasks?status=open&when=any')).meta.total).toBe(data.tasks.open);
    }
    for (const team of data.teams) {
      const register = await get(session, `/daily-compliance?period=this_month&managerId=${team.lead.id}`);
      expect(team).toMatchObject({
        people: register.data.totals.people,
        missing: register.data.totals.missing,
        rate: register.data.totals.rate,
      });
    }
    return data;
  }

  it('for an Admin: everyone, teams of the people at the top, urgent overdue first', async () => {
    await someWork();
    const data = await reconcile(admin);
    expect(data.tasks.open).toBe(3);
    expect(data.tasks.overdue).toBe(2);
    expect(data.tasks.urgent[0].priority).toBe('CRITICAL'); // most urgent first
    expect(data.tasks.byStatus).toMatchObject({ COMPLETED: 1, BLOCKED: 1, TODO: 2 });
    // Stage 18E: the one completed task gives the average resolution time of the last 30 days.
    expect(data.tasks.resolution).toMatchObject({ days: 30, completed: 1, priorAvgHours: null });
    expect(data.tasks.resolution.avgHours).toBeGreaterThanOrEqual(0);
    // The Admin's direct reports lead the teams: manager and peerManager.
    expect(data.teams.map((t) => t.lead.id).sort()).toEqual([eid(c.manager), eid(c.peerManager)].sort());
    expect(data.thisWeek).toEqual(data.trends.at(-1));
    expect(data.projects.total).toBe(1);
  });

  it('for a Manager: only their tree', async () => {
    await someWork();
    const manager = await signIn(app, { user: c.manager.user });
    const data = await reconcile(manager);
    expect(data.tasks.open).toBe(2); // the peer team's blocked task is not counted
    expect(data.tasks.byStatus.BLOCKED).toBeUndefined();
    expect(data.teams.map((t) => t.lead.id).sort()).toEqual([eid(c.report), eid(c.subManager)].sort());
  });

  it('for an Employee: their own numbers and projects, no team blocks', async () => {
    await someWork();
    const employee = await signIn(app, { user: c.report.user });
    const data = await reconcile(employee);
    expect(data.tasks).toBeNull();
    expect(data.teams).toEqual([]);
    expect(data.projects.top.map((p) => p.project.name)).toEqual(['Intranet']);
    expect(data.thisWeek.completed).toBe(1);
  });

  it('says when daily reporting is not set up', async () => {
    await resetData();
    c = await createCompany();
    admin = await signIn(app, { user: c.admin.user });
    expect((await get(admin, '/dashboard')).data).toEqual({ setup: false });
  });
});
