import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, Employee, Task, TaskStatusHistory } from '../src/database/models/index.js';
import { median } from '../src/modules/reports/taskData.js';
import { addDays, localDate } from '../src/utils/workTime.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/**
 * Stage 5B reports (D-81 … D-84): task performance, project progress, team capacity and activity — each only
 * with what the viewer may see, totals equal to their rows, and a CSV of the same rows.
 */
const app = buildApp();
let c;
let admin;
const today = () => localDate(new Date(), 'UTC');
const eid = (person) => Number(person.employee.id);
const get = (session, url) => session.agent.get(`/api/v1/reports${url}`);
const HOUR = 3600000;

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  await Employee.update({ hiredOn: addDays(today(), -30) }, { where: {} });
  admin = await signIn(app, { user: c.admin.user });
  await send(admin, 'put', '/api/v1/admin/work-calendar').send({
    timezone: 'UTC',
    workingWeekdays: [1, 2, 3, 4, 5, 6, 7],
    activeFrom: addDays(today(), -10),
  });
});

const newTask = async (session, body) =>
  (await send(session, 'post', '/api/v1/tasks').send({ title: 'Task', ...body })).body.data;
async function move(session, task, toStatus, reason) {
  const res = await send(session, 'post', `/api/v1/tasks/${task.id}/transition`).send({
    toStatus,
    rowVersion: task.rowVersion,
    reason,
  });
  expect(res.status).toBe(200);
  return res.body.data;
}

describe('task performance (D-81)', () => {
  it('measures cycle time, aging, on-time completion and reopens from the history', async () => {
    const report = await signIn(app, { user: c.report.user });
    const due = (hours) => new Date(Date.now() + hours * HOUR).toISOString();

    // On time: started, completed before its due time.
    let onTime = await newTask(admin, { title: 'On time', assigneeEmployeeId: eid(c.report), dueAt: due(24) });
    onTime = await move(report, onTime, 'IN_PROGRESS');
    await move(report, onTime, 'COMPLETED');
    // Late: due an hour ago, completed now — then reopened once and completed again.
    let late = await newTask(admin, { title: 'Late', assigneeEmployeeId: eid(c.report), dueAt: due(-1) });
    late = await move(report, late, 'IN_PROGRESS');
    late = await move(report, late, 'COMPLETED');
    late = await move(admin, late, 'IN_PROGRESS', 'Missed a case');
    await move(report, late, 'COMPLETED');
    // Completed without ever being In progress (e.g. old data): cycle time is unavailable, not made up.
    const legacy = await newTask(admin, { title: 'Legacy', assigneeEmployeeId: eid(c.report) });
    await Task.update({ status: 'COMPLETED', completedAt: new Date() }, { where: { id: legacy.id } });
    // Still open.
    await newTask(admin, { title: 'Open', assigneeEmployeeId: eid(c.report), priority: 'HIGH' });

    const res = await get(admin, `/tasks?employeeId=${eid(c.report)}`);
    expect(res.status).toBe(200);
    const byTitle = Object.fromEntries(res.body.data.rows.map((r) => [r.title, r]));
    expect(byTitle['On time']).toMatchObject({ onTime: true, completedInPeriod: true, reopens: 0 });
    expect(byTitle['On time'].cycleMinutes).not.toBeNull();
    expect(byTitle.Late).toMatchObject({ onTime: false, reopens: 1 });
    expect(byTitle.Legacy).toMatchObject({ cycleMinutes: null, completedInPeriod: false });
    expect(byTitle.Open.agingMinutes).toBeGreaterThanOrEqual(0);
    expect(byTitle.Open.overdue).toBe(false);
    expect(res.body.data.totals).toMatchObject({
      tasks: 4,
      open: 1,
      completedInPeriod: 2,
      completedWithDue: 2,
      onTimeRate: 50,
      cycleUnavailable: 1,
      reopens: 1,
    });

    // Filters.
    const open = await get(admin, `/tasks?employeeId=${eid(c.report)}&status=open`);
    expect(open.body.data.rows.map((r) => r.title)).toEqual(['Open']);
    expect((await get(admin, `/tasks?employeeId=${eid(c.report)}&priority=HIGH`)).body.meta.total).toBe(1);
    expect((await get(admin, `/tasks?employeeId=${eid(c.report)}&projectId=none`)).body.meta.total).toBe(4);
  });

  it('leaves out tasks that were closed before the period, unless "any time" is chosen', async () => {
    const old = await newTask(admin, { title: 'Old', assigneeEmployeeId: eid(c.report) });
    await move(admin, old, 'CANCELLED', 'Not needed');
    const longAgo = new Date(Date.now() - 90 * 86400000);
    await Task.update({ createdAt: longAgo }, { where: { id: old.id }, silent: true });
    await TaskStatusHistory.update({ changedAt: longAgo }, { where: { taskId: old.id } });

    expect((await get(admin, `/tasks?employeeId=${eid(c.report)}`)).body.meta.total).toBe(0);
    expect((await get(admin, `/tasks?employeeId=${eid(c.report)}&when=any`)).body.meta.total).toBe(1);
  });

  it('counts only tasks the viewer may see', async () => {
    const peer = await signIn(app, { user: c.peerManager.user });
    await newTask(peer, { title: 'Peer task', assigneeEmployeeId: eid(c.peerReport) });
    await newTask(admin, { title: 'Tree task', assigneeEmployeeId: eid(c.indirect) });
    const manager = await signIn(app, { user: c.manager.user });
    const titles = (await get(manager, '/tasks')).body.data.rows.map((r) => r.title);
    expect(titles).toEqual(['Tree task']);
    // A people filter for someone outside the tree shows nothing.
    expect((await get(manager, `/tasks?employeeId=${eid(c.peerReport)}`)).body.data.rows).toEqual([]);
    const employee = await signIn(app, { user: c.indirect.user });
    expect((await get(employee, '/tasks')).body.data.rows.map((r) => r.title)).toEqual(['Tree task']);
  });

  it('downloads the same rows as CSV', async () => {
    await newTask(admin, { title: '=cmd|calc', assigneeEmployeeId: eid(c.report) });
    const res = await get(admin, '/tasks?format=csv');
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    const lines = res.text.trim().split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("'=cmd|calc");
    const audit = await AuditLog.findOne({ where: { action: 'REPORT_EXPORTED', resourceId: 'task_performance' } });
    expect(audit.newValueJson).toMatchObject({ rows: 1, when: 'period' });
  });
});

describe('project progress (D-82)', () => {
  it('works out completion, status mix, due risk and remaining effort from the visible tasks', async () => {
    const project = (await send(admin, 'post', '/api/v1/projects').send({ name: 'Website' })).body.data;
    await send(admin, 'post', `/api/v1/projects/${project.id}/members`).send({ employeeId: eid(c.report) });
    const inProject = (body) => newTask(admin, { projectId: project.id, assigneeEmployeeId: eid(c.report), ...body });
    const report = await signIn(app, { user: c.report.user });

    let done = await inProject({ title: 'Done', estimatedMinutes: 60 });
    done = await move(report, done, 'IN_PROGRESS');
    await move(report, done, 'COMPLETED');
    await inProject({ title: 'Overdue', estimatedMinutes: 120, dueAt: new Date(Date.now() - HOUR).toISOString() });
    await inProject({ title: 'Soon', dueAt: new Date(Date.now() + 2 * 86400000).toISOString() });
    const dropped = await inProject({ title: 'Dropped', estimatedMinutes: 600 });
    await move(admin, dropped, 'CANCELLED', 'Out of scope');

    const res = await get(admin, `/projects?projectId=${project.id}`);
    expect(res.body.data.rows).toHaveLength(1);
    expect(res.body.data.rows[0]).toMatchObject({
      tasks: 3, // cancelled tasks do not count (6.3)
      completed: 1,
      completionPct: 33.3,
      open: 2,
      overdue: 1,
      dueSoon: 1,
      remainingMinutes: 120,
      unestimated: 1, // never counted as 0 effort
      completedInPeriod: 1,
      statusMix: { COMPLETED: 1, TODO: 2, CANCELLED: 1 },
    });
    expect(res.body.data.totals).toMatchObject({ projects: 1, tasks: 3, completionPct: 33.3 });

    // The overdue number opens exactly that task in the task report (any time, open, overdue).
    const drill = await get(admin, `/tasks?projectId=${project.id}&due=overdue&when=any`);
    expect(drill.body.data.rows.map((r) => r.title)).toEqual(['Overdue']);

    // Someone who cannot see the project does not get it.
    const peer = await signIn(app, { user: c.peerReport.user });
    expect((await get(peer, '/projects')).body.data.rows).toEqual([]);
    // Archived projects only when asked.
    await send(admin, 'post', `/api/v1/projects/${project.id}/archive`).send({});
    expect((await get(admin, '/projects')).body.data.rows).toEqual([]);
    expect((await get(admin, '/projects?archived=all')).body.data.rows).toHaveLength(1);
  });

  it('leaves cancelled tasks out of completion: 1 completed, 1 cancelled, 1 open = 50%', async () => {
    const project = (await send(admin, 'post', '/api/v1/projects').send({ name: 'Formula check' })).body.data;
    await send(admin, 'post', `/api/v1/projects/${project.id}/members`).send({ employeeId: eid(c.report) });
    const inProject = (title) => newTask(admin, { title, projectId: project.id, assigneeEmployeeId: eid(c.report) });
    const report = await signIn(app, { user: c.report.user });
    const done = await move(report, await inProject('Done'), 'IN_PROGRESS');
    await move(report, done, 'COMPLETED');
    await move(admin, await inProject('Cancelled'), 'CANCELLED', 'Not needed');
    await inProject('Open');

    const row = (await get(admin, `/projects?projectId=${project.id}`)).body.data.rows[0];
    expect(row).toMatchObject({ tasks: 2, completed: 1, completionPct: 50, open: 1 });
  });
});

describe('team capacity signal (D-83)', () => {
  it('shows open work per person in the tree, with shares that add up', async () => {
    await newTask(admin, { title: 'A', assigneeEmployeeId: eid(c.report), estimatedMinutes: 90 });
    const blocked = await newTask(admin, { title: 'B', assigneeEmployeeId: eid(c.report) });
    await move(admin, blocked, 'BLOCKED', 'Waiting for access');
    await newTask(admin, {
      title: 'C',
      assigneeEmployeeId: eid(c.indirect),
      dueAt: new Date(Date.now() - HOUR).toISOString(),
    });
    await newTask(admin, { title: 'D', assigneeEmployeeId: eid(c.peerReport) });

    const manager = await signIn(app, { user: c.manager.user });
    const res = await get(manager, '/team-capacity');
    const rows = res.body.data.rows;
    expect(rows.map((r) => r.employee.id).sort()).toEqual(
      [eid(c.manager), eid(c.report), eid(c.subManager), eid(c.indirect)].sort(),
    );
    const report = rows.find((r) => r.employee.id === eid(c.report));
    expect(report).toMatchObject({
      open: 2,
      blocked: 1,
      estimatedMinutes: 90,
      unestimated: 1,
      share: 66.7,
      assignedInPeriod: 2,
    });
    expect(rows.find((r) => r.employee.id === eid(c.indirect))).toMatchObject({ open: 1, overdue: 1, share: 33.3 });
    expect(res.body.data.totals).toMatchObject({ people: 4, open: 3, blocked: 1, overdue: 1 });
  });
});

describe('activity report (D-84)', () => {
  it('is Admin only and filters the audit log by task, event type and period', async () => {
    const task = await newTask(admin, { title: 'Audited', assigneeEmployeeId: eid(c.report) });
    await move(admin, task, 'BLOCKED', 'Waiting');
    const manager = await signIn(app, { user: c.manager.user });
    expect((await get(manager, '/activity')).status).toBe(403);

    const forTask = await get(admin, `/activity?taskId=${task.id}`);
    expect(forTask.status).toBe(200);
    const actions = forTask.body.data.rows.map((r) => r.action);
    expect(actions).toEqual(expect.arrayContaining(['TASK_CREATED']));
    expect(forTask.body.data.rows.every((r) => r.resource.type === 'task')).toBe(true);
    const blocked = forTask.body.data.rows.find((r) => r.reason === 'Waiting');
    expect(blocked).toBeTruthy();

    const byAction = await get(admin, '/activity?action=TASK_CREATED');
    expect(byAction.body.data.rows.every((r) => r.action === 'TASK_CREATED')).toBe(true);
    expect((await get(admin, '/activity?period=last_month')).body.meta.total).toBe(0);

    const csv = await get(admin, `/activity?taskId=${task.id}&format=csv`);
    expect(csv.text.trim().split('\r\n')).toHaveLength(forTask.body.meta.total + 1);
    expect(csv.text).toContain('Waiting');
  });
});

describe('helpers', () => {
  it('takes the middle value', () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 10])).toBe(3); // (2 + 3) / 2, rounded
  });
});
