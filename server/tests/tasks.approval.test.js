import { beforeEach, describe, expect, it } from 'vitest';
import {
  AuditLog,
  Employee,
  Notification,
  NotificationOutbox,
  Task,
  TaskAssignmentHistory,
  TaskStatusHistory,
} from '../src/database/models/index.js';
import { dispatchOutbox } from '../src/jobs/outboxDispatcher.js';
import { runReminders } from '../src/jobs/reminders.js';
import { addDays, localDate } from '../src/utils/workTime.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/**
 * Approval for tasks created by Employees (D-119 … D-131): an Employee's new task waits for the person chosen in
 * "Assigned by" (their managers or the project's Leads), who approves or rejects it; the employee can change it and
 * send it again. Waiting and rejected tasks are not work yet: no status moves, reminders, daily-update entries or
 * report numbers. Every rule about who may see and do what is checked here too.
 */
const app = buildApp();
let c;
let admin;

const eid = (person) => Number(person.employee.id);
const api = (path) => `/api/v1${path}`;
const create = (session, body) => send(session, 'post', api('/tasks')).send({ title: 'Write the FAQ', ...body });
const detail = async (session, id) => (await session.agent.get(api(`/tasks/${id}`))).body.data;
const approve = (session, task) =>
  send(session, 'post', api(`/tasks/${task.id}/approve`)).send({ rowVersion: task.rowVersion });
const reject = (session, task, reason) =>
  send(session, 'post', api(`/tasks/${task.id}/reject`)).send({
    rowVersion: task.rowVersion,
    ...(reason ? { reason } : {}),
  });
const options = async (session, query = '') =>
  (await session.agent.get(api(`/tasks/approver-options${query}`))).body.data;
const setApproval = (on) => send(admin, 'put', api('/admin/settings/tasks')).send({ employeeTasksNeedApproval: on });
const notices = async (person, eventCode) =>
  (await Notification.findAll({ where: { recipientUserId: person.user.id, eventCode } })).map((n) => n.title);

/** The report (Employee) creates a task with their manager as approver. */
async function waitingTask(body = {}) {
  const employee = await signIn(app, { user: c.report.user });
  const res = await create(employee, { approverEmployeeId: eid(c.manager), ...body });
  expect(res.status).toBe(201);
  return { employee, task: res.body.data };
}

async function project(owner, members = [], leads = []) {
  const res = await send(admin, 'post', api('/projects')).send({ name: 'Website', ownerEmployeeId: eid(owner) });
  const id = res.body.data.id;
  for (const person of [...members, ...leads]) {
    await send(admin, 'post', api(`/projects/${id}/members`)).send({ employeeId: eid(person) });
  }
  for (const person of leads) {
    await send(admin, 'patch', api(`/projects/${id}/members/${eid(person)}`)).send({ memberRole: 'LEAD' });
  }
  return res.body.data;
}

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
});

describe('creating: who needs approval and who approves (D-119, D-120)', () => {
  it("an Employee's task waits for the chosen approver: not assigned yet, the approver is asked", async () => {
    const { task } = await waitingTask();
    expect(task).toMatchObject({
      status: 'PENDING_APPROVAL',
      approver: { id: eid(c.manager) },
      approvedAt: null,
      assignee: { id: eid(c.report) },
      assignedBy: { employeeId: eid(c.report) }, // the creator until it is approved
      can: { approve: false, changeApprover: true, resubmit: false, assign: false },
    });
    // The assignment (history, "new task" notice, reports) only starts with the approval (D-125).
    expect(await TaskAssignmentHistory.count({ where: { taskId: task.id } })).toBe(0);
    expect(await NotificationOutbox.count({ where: { eventType: 'TASK_ASSIGNED' } })).toBe(0);
    expect(await NotificationOutbox.count({ where: { eventType: 'TASK_APPROVAL_REQUESTED' } })).toBe(1);
    await dispatchOutbox();
    expect(await notices(c.manager, 'TASK_APPROVAL_REQUESTED')).toEqual([
      `Waiting for your approval: ${task.taskNo} Write the FAQ`,
    ]);
  });

  it('"Self" (no approver) is an ordinary To do task: no approval, no notification (D-132)', async () => {
    const employee = await signIn(app, { user: c.report.user });
    const res = await create(employee, {});
    expect(res.status).toBe(201);
    expect(res.body.message).toBe('Task created.');
    expect(res.body.data).toMatchObject({
      status: 'TODO',
      approver: null,
      assignedBy: { employeeId: eid(c.report) }, // their own name
      can: { transitions: expect.arrayContaining([{ to: 'IN_PROGRESS', reasonRequired: false }]) },
    });
    expect(await TaskAssignmentHistory.count({ where: { taskId: res.body.data.id } })).toBe(1);
    expect(await NotificationOutbox.count({ where: { eventType: 'TASK_APPROVAL_REQUESTED' } })).toBe(0);
    await dispatchOutbox();
    expect(await Notification.count()).toBe(0); // nobody is told about a task you gave yourself
  });

  it('a chosen approver must be one of the options; otherwise nothing is created', async () => {
    const employee = await signIn(app, { user: c.report.user });
    for (const wrong of [c.report, c.peerManager, c.peerReport, c.subManager]) {
      const res = await create(employee, { approverEmployeeId: eid(wrong) });
      expect(res.status, wrong.employee.displayName).toBe(400);
      expect(res.body.error.details[0].field).toBe('approverEmployeeId');
    }
    expect(await Task.count()).toBe(0);
  });

  it('offers the managers (nearest first) and the Leads of the chosen project; Admins only when nobody else', async () => {
    const employee = await signIn(app, { user: c.report.user });
    // report → manager → admin: both managers.
    expect(await options(employee)).toMatchObject({
      available: true,
      options: [
        { id: eid(c.manager), group: 'MANAGER' },
        { id: eid(c.admin), group: 'MANAGER' },
      ],
    });
    const website = await project(c.peerManager, [c.report], [c.peerReport]);
    const withProject = await options(employee, `?projectId=${website.id}`);
    expect(withProject.options.map((o) => [o.id, o.group])).toEqual([
      [eid(c.manager), 'MANAGER'],
      [eid(c.admin), 'MANAGER'],
      [eid(c.peerManager), 'LEAD'], // the owner is a Lead too (D-97)
      [eid(c.peerReport), 'LEAD'],
    ]);
    // Someone without managers and without a project: the Admins.
    await Employee.update({ managerEmployeeId: null }, { where: { id: eid(c.report) } });
    expect((await options(employee)).options.map((o) => [o.id, o.group])).toEqual([[eid(c.admin), 'ADMIN']]);
    // A project the employee cannot see is not found.
    const hidden = await project(c.peerManager);
    expect((await employee.agent.get(api(`/tasks/approver-options?projectId=${hidden.id}`))).status).toBe(404);
  });

  it('no approval for Managers, Admins, an Employee in a project they lead, or when the setting is off', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    expect(await options(manager)).toEqual({ available: false, options: [] });
    expect((await create(manager, { assigneeEmployeeId: eid(c.report) })).body.data.status).toBe('TODO');
    expect((await create(admin, {})).body.data.status).toBe('TODO');

    const website = await project(c.peerManager, [], [c.report]);
    const lead = await signIn(app, { user: c.report.user });
    expect((await options(lead, `?projectId=${website.id}`)).available).toBe(false);
    expect((await create(lead, { projectId: website.id })).body.data.status).toBe('TODO');

    expect((await setApproval(false)).status).toBe(200);
    expect((await options(lead)).available).toBe(false);
    // Setting off: "Assigned by" is hidden and every Employee task is Self, even if an approver is sent (D-132).
    const plain = await create(lead, { approverEmployeeId: eid(c.peerManager) });
    expect(plain.body.data).toMatchObject({ status: 'TODO', approver: null });
    expect(await TaskAssignmentHistory.count({ where: { taskId: plain.body.data.id } })).toBe(1);
  });

  it('only Admins change the setting; the change is audited (D-129)', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    expect(
      (await send(manager, 'put', api('/admin/settings/tasks')).send({ employeeTasksNeedApproval: false })).status,
    ).toBe(403);
    expect((await admin.agent.get(api('/admin/settings/tasks'))).body.data).toEqual({
      employeeTasksNeedApproval: true,
    });
    await setApproval(false);
    expect((await admin.agent.get(api('/admin/settings/tasks'))).body.data).toEqual({
      employeeTasksNeedApproval: false,
    });
    const entry = await AuditLog.findOne({ where: { action: 'TASK_SETTINGS_CHANGED' } });
    expect(entry.newValueJson).toEqual({ employeeTasksNeedApproval: false });
  });
});

describe('while it waits (D-122, D-128)', () => {
  it('once sent for approval, "Self" is gone: changing or sending again needs an approver (D-132)', async () => {
    const { employee, task } = await waitingTask();
    const toSelf = await send(employee, 'patch', api(`/tasks/${task.id}`)).send({
      approverEmployeeId: null,
      rowVersion: task.rowVersion,
    });
    expect(toSelf.status).toBe(400);
    expect((await detail(employee, task.id)).status).toBe('PENDING_APPROVAL');

    const manager = await signIn(app, { user: c.manager.user });
    const rejected = (await reject(manager, task, 'No.')).body.data;
    for (const body of [{}, { approverEmployeeId: null }, { approverEmployeeId: eid(c.report) }]) {
      const res = await send(employee, 'post', api(`/tasks/${task.id}/resubmit`)).send({
        ...body,
        rowVersion: rejected.rowVersion,
      });
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect((await detail(employee, task.id)).status).toBe('REJECTED');
  });

  it('the employee cannot start it, but can edit it, change the approver or withdraw it without a reason', async () => {
    const { employee, task } = await waitingTask();
    expect(task.can.transitions).toEqual([{ to: 'CANCELLED', reasonRequired: false }]);
    const start = await send(employee, 'post', api(`/tasks/${task.id}/transition`)).send({
      toStatus: 'IN_PROGRESS',
      rowVersion: task.rowVersion,
    });
    expect(start.status).toBe(409); // not a move a waiting task knows

    const edited = await send(employee, 'patch', api(`/tasks/${task.id}`)).send({
      title: 'Write the pricing FAQ',
      approverEmployeeId: eid(c.admin),
      rowVersion: task.rowVersion,
    });
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ title: 'Write the pricing FAQ', approver: { id: eid(c.admin) } });
    expect(await NotificationOutbox.count({ where: { eventType: 'TASK_APPROVAL_REQUESTED' } })).toBe(2);
    const wrong = await send(employee, 'patch', api(`/tasks/${task.id}`)).send({
      approverEmployeeId: eid(c.peerManager),
      rowVersion: edited.body.data.rowVersion,
    });
    expect(wrong.status).toBe(400);

    const withdrawn = await send(employee, 'post', api(`/tasks/${task.id}/transition`)).send({
      toStatus: 'CANCELLED',
      rowVersion: edited.body.data.rowVersion,
    });
    expect(withdrawn.status).toBe(200);
    // Withdrawn before approval: it is sent again (with an approver), never just restored to To do.
    expect(withdrawn.body.data.can).toMatchObject({ transitions: [], resubmit: true });
  });

  it('is never overdue, gets no reminders and is not offered in the daily update', async () => {
    const past = new Date(Date.now() - 3600000).toISOString();
    const { employee, task } = await waitingTask({ dueAt: past });
    expect(task.overdue).toBe(false);
    const overdue = await employee.agent.get(api('/tasks?view=mine&due=overdue'));
    expect(overdue.body.data).toEqual([]);
    const mine = await employee.agent.get(api('/tasks?view=mine'));
    expect(mine.body.data.map((t) => t.id)).toEqual([task.id]); // still in their open list
    expect((await employee.agent.get(api('/tasks/summary'))).body.data.mine).toMatchObject({ open: 1, overdue: 0 });
    expect((await runReminders()).overdue).toBe(0);
    expect((await employee.agent.get(api('/daily-reports/task-options'))).body.data).toEqual([]);
  });

  it('the approver sees it even outside their team (a project Lead); others do not', async () => {
    const website = await project(c.manager, [c.report], [c.peerReport]);
    const { task } = await waitingTask({ projectId: website.id, approverEmployeeId: eid(c.peerReport) });
    const lead = await signIn(app, { user: c.peerReport.user });
    // A Lead of the project may also edit its tasks (D-97); approving is theirs as the chosen approver.
    expect((await detail(lead, task.id)).can).toMatchObject({ approve: true, changeApprover: false, assign: false });
    const waiting = await lead.agent.get(api('/tasks?view=approvals'));
    expect(waiting.body.data.map((t) => t.id)).toEqual([task.id]);
    expect((await lead.agent.get(api('/tasks/summary'))).body.data.approvals.total).toBe(1);

    const stranger = await signIn(app, { user: c.peerManager.user });
    expect((await stranger.agent.get(api(`/tasks/${task.id}`))).status).toBe(404);
    expect((await approve(stranger, task)).status).toBe(404);
  });
});

describe('deciding (D-121, D-123, D-124)', () => {
  it('approving: To do, "Assigned by" the approver, assigned from now on, the employee is told', async () => {
    const { employee, task } = await waitingTask();
    // Nobody but the approver or an Admin: not the employee, not another manager in the chain.
    expect((await approve(employee, task)).status).toBe(403);
    const subManager = await signIn(app, { user: c.subManager.user });
    expect((await approve(subManager, task)).status).toBe(404);

    const manager = await signIn(app, { user: c.manager.user });
    const res = await approve(manager, task);
    expect(res.status).toBe(200);
    expect(res.body.message).toBe('Task approved.');
    expect(res.body.data).toMatchObject({
      status: 'TODO',
      approvedAt: expect.any(String),
      approvedBy: c.manager.employee.displayName,
      assignedBy: { employeeId: eid(c.manager) },
    });
    expect(
      await TaskStatusHistory.count({ where: { taskId: task.id, fromStatus: 'PENDING_APPROVAL', toStatus: 'TODO' } }),
    ).toBe(1);
    expect(await TaskAssignmentHistory.count({ where: { taskId: task.id, toEmployeeId: eid(c.report) } })).toBe(1);
    expect((await approve(manager, res.body.data)).status).toBe(409); // decided already

    await dispatchOutbox();
    expect(await notices(c.report, 'TASK_APPROVED')).toEqual([`Approved: ${task.taskNo} Write the FAQ`]);
    // Now it is ordinary work: the employee may start it.
    const mine = await detail(employee, task.id);
    expect(mine.can.transitions.map((m) => m.to)).toContain('IN_PROGRESS');
  });

  it('an Admin may decide instead of the approver', async () => {
    const { task } = await waitingTask();
    expect((await approve(admin, task)).body.data).toMatchObject({
      status: 'TODO',
      approvedBy: c.admin.employee.displayName,
    });
  });

  it('rejecting needs a reason; the task is read-only, the employee is told why and can send it again', async () => {
    const { employee, task } = await waitingTask();
    const manager = await signIn(app, { user: c.manager.user });
    const noReason = await reject(manager, task);
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.details[0].field).toBe('reason');

    const res = await reject(manager, task, 'Too big: split it first.');
    expect(res.status).toBe(200);
    await dispatchOutbox();
    expect(await notices(c.report, 'TASK_REJECTED')).toEqual([`Rejected: ${task.taskNo} Write the FAQ`]);
    const rejected = await detail(employee, task.id);
    expect(rejected).toMatchObject({
      status: 'REJECTED',
      rejectedReason: 'Too big: split it first.',
      can: { update: true, transitions: [], resubmit: true, approve: false },
    });
    // Only its creator sends it again; the manager may not.
    const body = { approverEmployeeId: eid(c.admin), rowVersion: rejected.rowVersion };
    expect((await send(manager, 'post', api(`/tasks/${task.id}/resubmit`)).send(body)).status).toBe(403);
    const again = await send(employee, 'post', api(`/tasks/${task.id}/resubmit`)).send(body);
    expect(again.status).toBe(200);
    expect(again.body.message).toBe(`Task sent to ${c.admin.employee.displayName} for approval.`);
    expect(again.body.data).toMatchObject({ status: 'PENDING_APPROVAL', approver: { id: eid(c.admin) } });
    // The history keeps every round.
    const rounds = await TaskStatusHistory.findAll({ where: { taskId: task.id }, order: [['id', 'ASC']] });
    expect(rounds.map((r) => `${r.fromStatus}→${r.toStatus}`)).toEqual([
      'PENDING_APPROVAL→REJECTED',
      'REJECTED→PENDING_APPROVAL',
    ]);
  });

  it('a Lead approver sees it while it waits and once approved, not after rejecting it (D-128)', async () => {
    const website = await project(c.manager, [c.report], [c.peerReport]);
    const toReject = (await waitingTask({ projectId: website.id, approverEmployeeId: eid(c.peerReport) })).task;
    const toApprove = (await waitingTask({ projectId: website.id, approverEmployeeId: eid(c.peerReport) })).task;
    // Out of the project: from now on only the approver rule lets them see these tasks.
    expect(
      (await send(admin, 'delete', api(`/projects/${website.id}/members/${eid(c.peerReport)}`)).send({})).status,
    ).toBe(200);
    const lead = await signIn(app, { user: c.peerReport.user });
    expect((await lead.agent.get(api(`/tasks/${toReject.id}`))).status).toBe(200);
    expect((await reject(lead, toReject, 'Not now.')).status).toBe(200);
    expect((await lead.agent.get(api(`/tasks/${toReject.id}`))).status).toBe(404);
    expect((await approve(lead, toApprove)).status).toBe(200);
    expect((await lead.agent.get(api(`/tasks/${toApprove.id}`))).status).toBe(200);
  });
});

describe('reports, notifications and the reminder (D-125, D-126, D-131)', () => {
  it('reports leave out waiting and rejected tasks; an approved one counts and shows "Assigned by"', async () => {
    const today = localDate(new Date(), 'UTC');
    await Employee.update({ hiredOn: addDays(today, -30) }, { where: {} });
    await send(admin, 'put', api('/admin/work-calendar')).send({
      timezone: 'UTC',
      workingWeekdays: [1, 2, 3, 4, 5, 6, 7],
      activeFrom: addDays(today, -10),
    });
    const { task } = await waitingTask({ title: 'Approved one' });
    await waitingTask({ title: 'Still waiting' });
    const third = (await waitingTask({ title: 'Rejected one' })).task;
    const manager = await signIn(app, { user: c.manager.user });
    await approve(manager, task);
    await reject(manager, third, 'No.');

    const summary = await manager.agent.get(api('/reports/employees'));
    const row = summary.body.data.rows.find((r) => r.employee.id === eid(c.report));
    expect(row.assigned).toBe(1);
    const tasks = await manager.agent.get(api('/reports/tasks?when=any'));
    expect(tasks.body.data.rows.map((t) => t.title)).toEqual(['Approved one']);
    const csv = await manager.agent.get(api('/reports/tasks?when=any&format=csv'));
    expect(csv.text.split('\n')[0]).toContain('Assignee,Assigned by,');
    expect(csv.text).toContain(`${c.report.employee.displayName},${c.manager.employee.displayName},`);
  });

  it('reminds the approver once after 2 working days, and again only for a new approver', async () => {
    const { employee, task } = await waitingTask();
    expect((await runReminders({ now: new Date(Date.now() + 3600000) })).approval).toBe(0); // too early
    const later = new Date(Date.now() + 5 * 86400000); // 5 days always hold at least 2 working days
    expect((await runReminders({ now: later })).approval).toBe(1);
    expect((await runReminders({ now: later })).approval).toBe(0); // once
    expect(await notices(c.manager, 'TASK_APPROVAL_REMINDER')).toEqual([
      `Still waiting for your approval: ${task.taskNo} Write the FAQ`,
    ]);
    await send(employee, 'patch', api(`/tasks/${task.id}`)).send({
      approverEmployeeId: eid(c.admin),
      rowVersion: task.rowVersion,
    });
    expect((await runReminders({ now: later })).approval).toBe(1);

    // Switched off like the other rules.
    await send(admin, 'patch', api('/notifications/settings/rules/TASK_APPROVAL_REMINDER')).send({ enabled: false });
    expect((await runReminders({ now: new Date(Date.now() + 20 * 86400000) })).approval).toBe(0);
  });
});
