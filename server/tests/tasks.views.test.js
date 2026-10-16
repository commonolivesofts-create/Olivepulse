import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, Task, TaskComment } from '../src/database/models/index.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

const app = buildApp();
let c;
let admin;

const eid = (person) => Number(person.employee.id);
const create = async (session, body) =>
  (await send(session, 'post', '/api/v1/tasks').send({ title: 'Prepare launch plan', ...body })).body.data;
const move = async (session, task, toStatus, reason) =>
  (
    await send(session, 'post', `/api/v1/tasks/${task.id}/transition`).send({
      toStatus,
      rowVersion: task.rowVersion,
      ...(reason ? { reason } : {}),
    })
  ).body.data;
const comment = (session, task, body) => send(session, 'post', `/api/v1/tasks/${task.id}/comments`).send({ body });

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

describe('comments (D-38)', () => {
  it('lets anyone who sees the task comment, the author edit, and hides deleted text', async () => {
    const project = await projectWith(c.peerManager, [c.report, c.peerReport]);
    const task = await create(admin, { projectId: project.id, assigneeEmployeeId: eid(c.peerReport) });
    const report = await signIn(app, { user: c.report.user }); // project member, not related to the task
    const peer = await signIn(app, { user: c.peerReport.user });

    const added = await comment(report, task, 'Can I help with the copy?');
    expect(added.status).toBe(201);
    expect(added.body.data).toEqual([
      expect.objectContaining({ body: 'Can I help with the copy?', mine: true, can: { edit: true, delete: true } }),
    ]);
    const commentId = added.body.data[0].id;

    // Someone else sees it but cannot change it.
    const seen = (await peer.agent.get(`/api/v1/tasks/${task.id}/comments`)).body.data;
    expect(seen[0]).toMatchObject({ mine: false, can: { edit: false, delete: false } });
    expect(
      (await send(peer, 'patch', `/api/v1/tasks/${task.id}/comments/${commentId}`).send({ body: 'Hacked' })).status,
    ).toBe(403);
    expect((await send(peer, 'delete', `/api/v1/tasks/${task.id}/comments/${commentId}`)).status).toBe(403);

    const edited = await send(report, 'patch', `/api/v1/tasks/${task.id}/comments/${commentId}`).send({
      body: 'Can I help with the homepage copy?',
    });
    expect(edited.body.data[0].editedAt).not.toBeNull();

    // Admin moderation: delete keeps the row but hides the text.
    const deleted = await send(admin, 'delete', `/api/v1/tasks/${task.id}/comments/${commentId}`);
    expect(deleted.body.data[0]).toMatchObject({ deleted: true, body: null, can: { edit: false, delete: false } });
    expect(await TaskComment.count()).toBe(1);
    expect(
      await AuditLog.count({
        where: { action: ['TASK_COMMENT_ADDED', 'TASK_COMMENT_EDITED', 'TASK_COMMENT_DELETED'] },
      }),
    ).toBe(3);
  });

  it('refuses empty comments, other tasks’ comment IDs and people who cannot see the task', async () => {
    const task = await create(admin, { assigneeEmployeeId: eid(c.report) });
    const other = await create(admin, {});
    expect((await comment(admin, task, '   ')).status).toBe(400);
    const id = (await comment(admin, task, 'First')).body.data[0].id;
    expect((await send(admin, 'delete', `/api/v1/tasks/${other.id}/comments/${id}`)).status).toBe(404);

    const outsider = await signIn(app, { user: c.peerReport.user });
    expect((await comment(outsider, task, 'Hi')).status).toBe(404);
    expect((await outsider.agent.get(`/api/v1/tasks/${task.id}/comments`)).status).toBe(404);
  });

  it('allows comments on closed tasks', async () => {
    let task = await create(admin, {});
    task = await move(admin, task, 'IN_PROGRESS');
    task = await move(admin, task, 'COMPLETED');
    expect((await comment(admin, task, 'Nice work')).status).toBe(201);
  });
});

describe('board (D-39)', () => {
  it('groups visible tasks by status; Completed only for 14 days; no Cancelled column', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    await create(manager, { assigneeEmployeeId: eid(c.report) });
    let started = await create(manager, { assigneeEmployeeId: eid(c.report) });
    started = await move(manager, started, 'IN_PROGRESS');
    const recent = await move(manager, started, 'COMPLETED');
    let old = await create(manager, { assigneeEmployeeId: eid(c.report), title: 'Old one' });
    old = await move(manager, old, 'IN_PROGRESS');
    old = await move(manager, old, 'COMPLETED');
    await Task.update({ completedAt: new Date(Date.now() - 20 * 86400000) }, { where: { id: old.id } });
    const cancelled = await create(manager, {});
    await move(manager, cancelled, 'CANCELLED', 'Not needed');
    await create(admin, { assigneeEmployeeId: eid(c.peerReport) }); // outside the manager's scope

    const board = (await manager.agent.get('/api/v1/tasks/board')).body.data;
    expect(board.columns.map((col) => col.status)).toEqual([
      'TODO',
      'IN_PROGRESS',
      'BLOCKED',
      'IN_REVIEW',
      'COMPLETED',
    ]);
    const byStatus = Object.fromEntries(board.columns.map((col) => [col.status, col]));
    expect(byStatus.TODO.total).toBe(1);
    expect(byStatus.COMPLETED.items.map((t) => t.id)).toEqual([recent.id]);

    const mine = (await manager.agent.get('/api/v1/tasks/board?view=mine')).body.data;
    expect(mine.columns.reduce((sum, col) => sum + col.total, 0)).toBe(0); // the cancelled one is not shown
  });
});

describe('home summary (D-43)', () => {
  it('counts my and my team’s tasks with the same rules as the list filters', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    await create(manager, { dueAt: '2020-01-01T10:00:00.000Z' }); // mine, overdue
    await create(manager, { dueAt: new Date(Date.now() + 2 * 86400000).toISOString() }); // mine, due soon
    const forTeam = await create(manager, { assigneeEmployeeId: eid(c.indirect) });
    await move(manager, forTeam, 'BLOCKED', 'Waiting');

    const summary = (await manager.agent.get('/api/v1/tasks/summary')).body.data;
    expect(summary.mine).toMatchObject({ open: 2, overdue: 1, dueSoon: 1, blocked: 0 });
    expect(summary.team).toMatchObject({ open: 1, blocked: 1 });
    expect(summary.nextDue).toHaveLength(2);
    expect(summary.nextDue[0].overdue).toBe(true);

    // The numbers reconcile with the lists the widgets link to.
    const list = async (query) => (await manager.agent.get(`/api/v1/tasks?${query}`)).body.meta.total;
    expect(await list('view=mine&due=overdue')).toBe(summary.mine.overdue);
    expect(await list('view=mine&due=next7')).toBe(summary.mine.dueSoon);
    expect(await list('view=team&status=BLOCKED')).toBe(summary.team.blocked);

    const employee = await signIn(app, { user: c.report.user });
    expect((await employee.agent.get('/api/v1/tasks/summary')).body.data.team).toBeNull();
  });
});

describe('project tasks and updates (PRJ-003, D-40)', () => {
  it('lists and counts only the tasks the viewer can see, with recent updates', async () => {
    const project = await projectWith(c.peerManager, [c.report, c.peerReport]);
    const reportTask = await create(admin, { projectId: project.id, assigneeEmployeeId: eid(c.report) });
    await create(admin, { projectId: project.id, assigneeEmployeeId: eid(c.peerReport) });
    await move(admin, reportTask, 'IN_PROGRESS');
    await comment(admin, reportTask, 'Kick-off done');

    // Manager of `report`: not a member, sees the project through their team (D-27) and only their team's task.
    const manager = await signIn(app, { user: c.manager.user });
    const res = await manager.agent.get(`/api/v1/projects/${project.id}/tasks?status=all`);
    expect(res.status).toBe(200);
    expect(res.body.data.map((t) => t.id)).toEqual([reportTask.id]);
    expect(res.body.meta.summary).toMatchObject({ total: 1, open: 1 });

    // A member sees every task of the project (D-10).
    const peer = await signIn(app, { user: c.peerReport.user });
    expect((await peer.agent.get(`/api/v1/projects/${project.id}/tasks`)).body.meta.summary.total).toBe(2);

    const updates = (await manager.agent.get(`/api/v1/projects/${project.id}/updates`)).body.data;
    expect(updates.map((u) => u.type)).toEqual(['comment', 'status']);
    expect(updates[0]).toMatchObject({ excerpt: 'Kick-off done', task: { id: reportTask.id } });

    const outsider = await signIn(app, { user: c.indirect.user });
    expect((await outsider.agent.get(`/api/v1/projects/${project.id}/tasks`)).status).toBe(404);
    expect((await outsider.agent.get(`/api/v1/projects/${project.id}/updates`)).status).toBe(404);
  });

  it('keeps a member with open tasks (D-42) and keeps the project visible through tasks (D-41)', async () => {
    const project = await projectWith(c.peerManager, [c.report]);
    let task = await create(admin, { projectId: project.id, assigneeEmployeeId: eid(c.report) });
    const remove = () => send(admin, 'delete', `/api/v1/projects/${project.id}/members/${eid(c.report)}`);

    const blocked = await remove();
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('MEMBER_HAS_OPEN_TASKS');

    task = await move(admin, task, 'IN_PROGRESS');
    await move(admin, task, 'COMPLETED');
    expect((await remove()).status).toBe(200);

    // report is no longer a member, but their (completed) task is in the project.
    const manager = await signIn(app, { user: c.manager.user });
    expect((await manager.agent.get(`/api/v1/projects/${project.id}`)).status).toBe(200);
  });
});
