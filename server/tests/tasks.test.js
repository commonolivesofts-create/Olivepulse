import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, Employee, TaskAssignmentHistory, TaskStatusHistory } from '../src/database/models/index.js';
import { allowedMoves } from '../src/modules/tasks/tasks.workflow.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

const app = buildApp();
let c;
let admin;

const eid = (person) => Number(person.employee.id);
const create = (session, body) =>
  send(session, 'post', '/api/v1/tasks').send({ title: 'Prepare launch plan', ...body });
const move = (session, task, toStatus, reason) =>
  send(session, 'post', `/api/v1/tasks/${task.id}/transition`).send({
    toStatus,
    rowVersion: task.rowVersion,
    ...(reason ? { reason } : {}),
  });
const list = async (session, query = '') => (await session.agent.get(`/api/v1/tasks?${query}`)).body;
const ids = (body) => body.data.map((task) => task.id);

/** Switches "Tasks created by Employees need approval" off (D-129); resetData switches it on again. */
const approvalOff = () => send(admin, 'put', '/api/v1/admin/settings/tasks').send({ employeeTasksNeedApproval: false });

async function projectWith(owner, members = []) {
  const res = await send(admin, 'post', '/api/v1/projects').send({ name: 'Website', ownerEmployeeId: eid(owner) });
  for (const member of members) {
    await send(admin, 'post', `/api/v1/projects/${res.body.data.id}/members`).send({ employeeId: eid(member) });
  }
  return res.body.data;
}

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
});

describe('creating tasks (TSK-001, TSK-002, AC-04, AC-05)', () => {
  it('an Employee creates a standalone task for themselves: TSK number, To do, history and audit', async () => {
    await approvalOff(); // when Employees' tasks need no approval (D-129); with approval: tasks.approval.test.js
    const employee = await signIn(app, { user: c.report.user });
    const res = await create(employee, { priority: 'HIGH', estimatedMinutes: 90 });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      taskNo: expect.stringMatching(/^TSK-\d{4,}$/),
      status: 'TODO',
      priority: 'HIGH',
      project: null,
      assignee: { id: eid(c.report) },
      creator: { employeeId: eid(c.report) },
      estimatedMinutes: 90,
      rowVersion: 1,
    });
    expect(res.body.data.taskNo).toBe(`TSK-${String(res.body.data.id).padStart(4, '0')}`);
    expect(await TaskAssignmentHistory.count({ where: { taskId: res.body.data.id, fromEmployeeId: null } })).toBe(1);
    expect(await AuditLog.count({ where: { action: 'TASK_CREATED' } })).toBe(1);
  });

  it('an Employee cannot assign to anyone else, even with a forged request (AC-04)', async () => {
    const employee = await signIn(app, { user: c.report.user });
    for (const other of [c.manager, c.indirect, c.peerReport]) {
      const res = await create(employee, { assigneeEmployeeId: eid(other) });
      expect(res.status).toBe(403);
    }
  });

  it('follows the assignment matrix (3.3): Manager → self and reports only; Admin → anyone', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    for (const person of [c.manager, c.report, c.subManager, c.indirect]) {
      expect((await create(manager, { assigneeEmployeeId: eid(person) })).status).toBe(201);
    }
    for (const person of [c.peerManager, c.peerReport, c.admin]) {
      expect((await create(manager, { assigneeEmployeeId: eid(person) })).status).toBe(403);
    }
    expect((await create(admin, { assigneeEmployeeId: eid(c.peerReport) })).status).toBe(201);

    await Employee.update({ status: 'INACTIVE' }, { where: { id: eid(c.indirect) } });
    const inactive = await create(manager, { assigneeEmployeeId: eid(c.indirect) });
    expect(inactive.status).toBe(400);
    expect(inactive.body.error.details[0].field).toBe('assigneeEmployeeId');
  });

  it('rejects a due date before the start and an estimate that is too large', async () => {
    const dates = await create(admin, { startOn: '2026-12-10', dueAt: '2026-12-01T17:00:00.000Z' });
    expect(dates.status).toBe(400);
    expect(dates.body.error.details[0].field).toBe('dueAt');
    expect((await create(admin, { estimatedMinutes: 100001 })).status).toBe(400);
    // Same day is fine, whatever the time zone.
    expect((await create(admin, { startOn: '2026-12-10', dueAt: '2026-12-09T22:00:00.000Z' })).status).toBe(201);
  });
});

describe('project tasks (TSK-002, D-33, AC-06)', () => {
  it('links a task to a project only if the assignee is a member and the project is open', async () => {
    const project = await projectWith(c.manager, [c.report]);
    const manager = await signIn(app, { user: c.manager.user });

    const linked = await create(manager, { projectId: project.id, assigneeEmployeeId: eid(c.report) });
    expect(linked.status).toBe(201);
    expect(linked.body.data.project).toMatchObject({ id: project.id, projectCode: project.projectCode });

    // In a project they do not lead, the assignee must already be a member (D-33).
    const notLead = await projectWith(c.peerManager, [c.manager, c.report]);
    const notMember = await create(manager, { projectId: notLead.id, assigneeEmployeeId: eid(c.indirect) });
    expect(notMember.status).toBe(400);
    expect(notMember.body.error.details[0].message).toMatch(/not a member/);
    // As owner (always a Lead) of the first project, the person is added as a member automatically (D-95).
    const added = await create(manager, { projectId: project.id, assigneeEmployeeId: eid(c.indirect) });
    expect(added.status).toBe(201);
    expect(added.body.message).toMatch(/was added to the project/);

    // A project the caller cannot see is refused as if it did not exist.
    const hidden = await projectWith(c.peerManager);
    const peer = await create(manager, { projectId: hidden.id });
    expect(peer.status).toBe(400);
    expect(peer.body.error.details[0].field).toBe('projectId');

    await send(admin, 'post', `/api/v1/projects/${project.id}/archive`);
    expect((await create(manager, { projectId: project.id })).status).toBe(400);
  });

  it('moves and detaches a task with readable history (PRJ-004)', async () => {
    const first = await projectWith(c.manager, [c.report]);
    const second = await projectWith(c.manager);
    const task = (await create(admin, { projectId: first.id, assigneeEmployeeId: eid(c.report) })).body.data;

    const blocked = await send(admin, 'patch', `/api/v1/tasks/${task.id}`).send({
      projectId: second.id,
      rowVersion: task.rowVersion,
    });
    expect(blocked.status).toBe(400); // report is not a member of the second project

    const detached = await send(admin, 'patch', `/api/v1/tasks/${task.id}`).send({ projectId: null, rowVersion: 1 });
    expect(detached.status).toBe(200);
    expect(detached.body.data).toMatchObject({ project: null, rowVersion: 2 });

    const activity = (await admin.agent.get(`/api/v1/tasks/${task.id}/activity`)).body.data;
    const edit = activity.find((item) => item.type === 'updated');
    expect(edit.oldValue.project).toBe(`${first.projectCode} · Website`);
    expect(edit.newValue.project).toBeNull();
  });

  it('project members see every task of the project, even outside their team (D-10)', async () => {
    const project = await projectWith(c.peerManager, [c.report, c.peerReport]);
    const task = (await create(admin, { projectId: project.id, assigneeEmployeeId: eid(c.peerReport) })).body.data;
    const report = await signIn(app, { user: c.report.user });
    const res = await report.agent.get(`/api/v1/tasks/${task.id}`);
    expect(res.status).toBe(200);
    // …but only to look at: they are not related to the task.
    expect(res.body.data.can).toEqual({
      update: false,
      assign: false,
      attach: false,
      transitions: [],
      approve: false,
      changeApprover: false,
      resubmit: false,
    });
    expect((await send(report, 'patch', `/api/v1/tasks/${task.id}`).send({ title: 'x', rowVersion: 1 })).status).toBe(
      403,
    );
  });
});

describe('who sees which task (D-30, AC-03)', () => {
  it('scopes detail and lists; out-of-scope IDs are not found', async () => {
    const reportTask = (await create(admin, { assigneeEmployeeId: eid(c.report) })).body.data;
    const indirectTask = (await create(admin, { assigneeEmployeeId: eid(c.indirect) })).body.data;
    const peerTask = (await create(admin, { assigneeEmployeeId: eid(c.peerReport) })).body.data;

    const manager = await signIn(app, { user: c.manager.user });
    expect(ids(await list(manager)).sort()).toEqual([reportTask.id, indirectTask.id].sort());
    expect((await manager.agent.get(`/api/v1/tasks/${peerTask.id}`)).status).toBe(404);
    expect(ids(await list(manager, 'view=team')).sort()).toEqual([reportTask.id, indirectTask.id].sort());
    expect(ids(await list(manager, 'view=mine'))).toEqual([]);

    const report = await signIn(app, { user: c.report.user });
    expect(ids(await list(report))).toEqual([reportTask.id]);
    expect((await report.agent.get(`/api/v1/tasks/${indirectTask.id}`)).status).toBe(404);
    expect((await report.agent.get(`/api/v1/tasks/${indirectTask.id}/activity`)).status).toBe(404);

    expect((await list(admin)).meta.total).toBe(3);
  });

  it('filters by status, search, project, overdue and due range (TSK-005)', async () => {
    const project = await projectWith(c.manager);
    const late = (await create(admin, { title: 'Late invoice', dueAt: '2020-01-01T10:00:00.000Z' })).body.data;
    const inProject = (
      await create(admin, { title: 'Homepage copy', projectId: project.id, assigneeEmployeeId: eid(c.manager) })
    ).body.data;
    const done = (await create(admin, { title: 'Old thing', dueAt: '2020-01-02T10:00:00.000Z' })).body.data;
    await move(admin, done, 'IN_PROGRESS');
    await move(admin, { ...done, rowVersion: 2 }, 'COMPLETED');

    expect(ids(await list(admin))).not.toContain(done.id); // default: open tasks only
    expect(ids(await list(admin, 'status=all'))).toContain(done.id);
    expect(ids(await list(admin, 'status=COMPLETED'))).toEqual([done.id]);
    expect(ids(await list(admin, 'q=invoice'))).toEqual([late.id]);
    expect(ids(await list(admin, `projectId=${project.id}`))).toEqual([inProject.id]);
    expect(ids(await list(admin, 'projectId=none'))).toEqual([late.id]);
    expect(ids(await list(admin, 'due=overdue'))).toEqual([late.id]); // completed tasks are never overdue
    expect(
      ids(await list(admin, 'status=all&dueFrom=2020-01-02T00:00:00.000Z&dueTo=2020-01-03T00:00:00.000Z')),
    ).toEqual([done.id]);
    const row = (await list(admin)).data.find((task) => task.id === late.id);
    expect(row.overdue).toBe(true);
  });
});

describe('status workflow (D-8, TSK-003)', () => {
  it('lets the assignee work the task and needs a reason to block', async () => {
    const task = (await create(admin, { assigneeEmployeeId: eid(c.report) })).body.data;
    const report = await signIn(app, { user: c.report.user });

    const started = await move(report, task, 'IN_PROGRESS');
    expect(started.status).toBe(200);
    expect(started.body.data.can.transitions.map((m) => m.to)).toEqual(['IN_REVIEW', 'BLOCKED', 'COMPLETED']);

    const noReason = await move(report, started.body.data, 'BLOCKED');
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.details[0].field).toBe('reason');
    const blocked = await move(report, started.body.data, 'BLOCKED', 'Waiting for the logo');
    expect(blocked.body.data).toMatchObject({ status: 'BLOCKED', blockedReason: 'Waiting for the logo' });

    expect((await move(report, blocked.body.data, 'COMPLETED')).status).toBe(409); // not a D-8 move
    expect(await TaskStatusHistory.count({ where: { taskId: task.id } })).toBe(2);
  });

  it('review: the assignee cannot approve a task someone else created; the creator or manager can', async () => {
    const managerSession = await signIn(app, { user: c.manager.user });
    const task = (await create(managerSession, { assigneeEmployeeId: eid(c.report) })).body.data;
    const report = await signIn(app, { user: c.report.user });
    let current = (await move(report, task, 'IN_PROGRESS')).body.data;
    current = (await move(report, current, 'IN_REVIEW')).body.data;
    expect(current.can.transitions).toEqual([]);
    expect((await move(report, current, 'COMPLETED')).status).toBe(403);

    // Sub-manager is not related to this task (assignee is not in their tree).
    const subManager = await signIn(app, { user: c.subManager.user });
    expect((await subManager.agent.get(`/api/v1/tasks/${task.id}`)).status).toBe(404);

    const completed = await move(managerSession, current, 'COMPLETED');
    expect(completed.status).toBe(200);
    expect(completed.body.data.completedAt).not.toBeNull();

    // Closed tasks are read-only (D-32) until reopened, which needs a reason and clears completedAt.
    const edit = await send(managerSession, 'patch', `/api/v1/tasks/${task.id}`).send({
      title: 'New title',
      rowVersion: completed.body.data.rowVersion,
    });
    expect(edit.status).toBe(409);
    expect(edit.body.error.code).toBe('TASK_CLOSED');
    expect((await move(managerSession, completed.body.data, 'IN_PROGRESS')).status).toBe(400);
    const reopened = await move(managerSession, completed.body.data, 'IN_PROGRESS', 'Typo in the copy');
    expect(reopened.body.data).toMatchObject({ status: 'IN_PROGRESS', completedAt: null });
  });

  it('a manager is never "manager" of their own task (D-37)', () => {
    const self = { admin: false, assignee: true, creator: false, manager: false };
    expect(allowedMoves('IN_REVIEW', self)).toEqual([]);
    expect(allowedMoves('IN_REVIEW', { ...self, creator: true })).toEqual(['COMPLETED', 'IN_PROGRESS', 'CANCELLED']);
    expect(allowedMoves('CANCELLED', self)).toEqual([]);
  });
});

describe('cancelling a started task (D-36)', () => {
  const nobody = { admin: false, assignee: false, creator: false, manager: false };

  it('lets the creator, the assignee’s manager and Admins cancel from In progress, Blocked and In review', () => {
    for (const from of ['IN_PROGRESS', 'BLOCKED', 'IN_REVIEW']) {
      for (const who of ['creator', 'manager', 'admin']) {
        expect(allowedMoves(from, { ...nobody, [who]: true }), `${who} from ${from}`).toContain('CANCELLED');
      }
      expect(allowedMoves(from, { ...nobody, assignee: true }), `assignee from ${from}`).not.toContain('CANCELLED');
    }
  });

  it('needs a reason, which the Activity list shows; the assignee cannot cancel', async () => {
    const managerSession = await signIn(app, { user: c.manager.user });
    const task = (await create(admin, { assigneeEmployeeId: eid(c.report) })).body.data;
    const report = await signIn(app, { user: c.report.user });
    const started = (await move(report, task, 'IN_PROGRESS')).body.data;
    expect(started.can.transitions.map((m) => m.to)).not.toContain('CANCELLED');
    expect((await move(report, started, 'CANCELLED', 'Not needed')).status).toBe(403);

    // The manager of the assignee (not the creator) may cancel, but only with a reason.
    const managerView = (await managerSession.agent.get(`/api/v1/tasks/${task.id}`)).body.data;
    expect(managerView.can.transitions).toContainEqual({ to: 'CANCELLED', reasonRequired: true });
    const noReason = await move(managerSession, started, 'CANCELLED');
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.details[0]).toMatchObject({
      field: 'reason',
      message: 'Say why the task is cancelled.',
    });
    const cancelled = await move(managerSession, started, 'CANCELLED', 'Client dropped the request');
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe('CANCELLED');

    const activity = (await managerSession.agent.get(`/api/v1/tasks/${task.id}/activity`)).body.data;
    expect(activity[0]).toMatchObject({
      type: 'status',
      from: 'IN_PROGRESS',
      to: 'CANCELLED',
      reason: 'Client dropped the request',
    });

    // Cancelling from To do now needs a reason too.
    const fresh = (await create(admin, {})).body.data;
    expect((await move(admin, fresh, 'CANCELLED')).status).toBe(400);
  });

  it('an Employee who created their own task cancels it (as creator) from Blocked and from In review', async () => {
    await approvalOff(); // tested here without approval (D-129); approval: tasks.approval.test.js
    const report = await signIn(app, { user: c.report.user });
    for (const stop of ['BLOCKED', 'IN_REVIEW']) {
      const task = (await create(report, {})).body.data;
      let current = (await move(report, task, 'IN_PROGRESS')).body.data;
      current = (await move(report, current, stop, stop === 'BLOCKED' ? 'Waiting' : undefined)).body.data;
      const res = await move(report, current, 'CANCELLED', 'Plans changed');
      expect(res.status, `from ${stop}`).toBe(200);
      expect(await TaskStatusHistory.count({ where: { taskId: task.id, toStatus: 'CANCELLED' } })).toBe(1);
    }
  });
});

describe('editing and reassigning', () => {
  it('detects concurrent edits with row_version', async () => {
    const task = (await create(admin, { assigneeEmployeeId: eid(c.report) })).body.data;
    const report = await signIn(app, { user: c.report.user });
    expect(
      (await send(report, 'patch', `/api/v1/tasks/${task.id}`).send({ title: 'Mine', rowVersion: 1 })).status,
    ).toBe(200);
    const stale = await send(admin, 'patch', `/api/v1/tasks/${task.id}`).send({ title: 'Theirs', rowVersion: 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('TASK_CHANGED');
    expect((await move(admin, task, 'IN_PROGRESS')).status).toBe(409);
  });

  it('reassigns within the matrix and records old and new assignee', async () => {
    const managerSession = await signIn(app, { user: c.manager.user });
    const task = (await create(managerSession, { assigneeEmployeeId: eid(c.report) })).body.data;
    const assign = (session, person, rowVersion = 1) =>
      send(session, 'post', `/api/v1/tasks/${task.id}/assign`).send({ assigneeEmployeeId: eid(person), rowVersion });

    expect((await assign(managerSession, c.peerReport)).status).toBe(403);
    const res = await assign(managerSession, c.indirect);
    expect(res.status).toBe(200);
    expect(res.body.data.assignee.id).toBe(eid(c.indirect));
    expect(await TaskAssignmentHistory.count({ where: { taskId: task.id } })).toBe(2);

    // The employee no longer assigned (and not the creator) loses sight of it.
    const report = await signIn(app, { user: c.report.user });
    expect((await report.agent.get(`/api/v1/tasks/${task.id}`)).status).toBe(404);
    const indirect = await signIn(app, { user: c.indirect.user });
    const seen = await indirect.agent.get(`/api/v1/tasks/${task.id}`);
    expect(seen.body.data.can.assign).toBe(false); // Employees assign to themselves only
    expect((await assign(indirect, c.report, 2)).status).toBe(403);

    const activity = (await managerSession.agent.get(`/api/v1/tasks/${task.id}/activity`)).body.data;
    expect(activity.filter((item) => item.type === 'assignment').map((item) => item.to)).toEqual([
      c.indirect.employee.displayName,
      c.report.employee.displayName,
    ]);
  });

  it('offers assignees by matrix and project membership', async () => {
    const project = await projectWith(c.manager, [c.report, c.peerReport]);
    const manager = await signIn(app, { user: c.manager.user });
    const all = (await manager.agent.get('/api/v1/tasks/assignee-options')).body.data.map((p) => p.id);
    expect(all.sort()).toEqual([c.manager, c.report, c.subManager, c.indirect].map(eid).sort());
    // The manager owns (and so leads) the project: its members first, then everyone else (D-93, D-95).
    const inProject = (await manager.agent.get(`/api/v1/tasks/assignee-options?projectId=${project.id}`)).body.data;
    const group = (name) => inProject.filter((p) => p.group === name);
    expect(
      group('MEMBER')
        .map((p) => p.id)
        .sort(),
    ).toEqual([c.manager, c.report, c.peerReport].map(eid).sort());
    expect(group('OTHER').map((p) => p.id)).toContain(eid(c.peerManager));
    expect(group('OTHER').every((p) => p.addsToProject)).toBe(true);
    expect(group('OTHER').map((p) => p.id)).not.toContain(eid(c.report));
    // In a project they only belong to: the members of their own team, as before.
    const notLed = await projectWith(c.peerManager, [c.manager, c.report, c.peerReport]);
    const member = (await manager.agent.get(`/api/v1/tasks/assignee-options?projectId=${notLed.id}`)).body.data;
    expect(member.map((p) => p.id).sort()).toEqual([eid(c.manager), eid(c.report)].sort());
    expect(member.every((p) => p.group === 'MEMBER')).toBe(true);

    const report = await signIn(app, { user: c.report.user });
    expect((await report.agent.get('/api/v1/tasks/assignee-options')).body.data.map((p) => p.id)).toEqual([
      eid(c.report),
    ]);
    const reportProjects = (await report.agent.get('/api/v1/tasks/project-options')).body.data.map((p) => p.id);
    expect(reportProjects.sort()).toEqual([project.id, notLed.id].sort());
  });
});
