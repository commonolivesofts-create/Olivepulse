import { beforeEach, describe, expect, it } from 'vitest';
import {
  AuditLog,
  Employee,
  NotificationOutbox,
  ProjectMember,
  Task,
  TaskAssignmentHistory,
  TaskAttachment,
} from '../src/database/models/index.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/**
 * Several assignees (D-115 … D-118): one task per person, created together or not at all, linked by group_task_id;
 * every copy lives on its own; "Also assigned to" shows only the copies the viewer may see; a file chosen in the form
 * goes to each copy.
 */
const app = buildApp();
let c;
let admin;

const eid = (person) => Number(person.employee.id);
const create = (session, body) =>
  send(session, 'post', '/api/v1/tasks').send({ title: 'Check the pricing page', ...body });
const detail = async (session, id) => (await session.agent.get(`/api/v1/tasks/${id}`)).body;
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

async function project(owner, members = []) {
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

describe('creating one task per person (D-115)', () => {
  it('a Manager gives a task to three people: three linked tasks, each with its own number, history and notice', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    const people = [c.report, c.subManager, c.indirect];
    const res = await create(manager, { assigneeEmployeeIds: people.map(eid), priority: 'HIGH' });
    expect(res.status).toBe(201);
    expect(res.body.message).toBe('3 tasks created, one for each person.');
    const { copies } = res.body.data;
    expect(copies.map((copy) => copy.assignee.id)).toEqual(people.map(eid));
    expect(new Set(copies.map((copy) => copy.taskNo)).size).toBe(3);
    expect(res.body.data).toMatchObject({ id: copies[0].id, assignee: { id: eid(c.report) }, priority: 'HIGH' });

    const rows = await Task.findAll({ order: [['id', 'ASC']] });
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(Number(row.groupTaskId)).toBe(copies[0].id); // the first copy's id, on every copy
      expect(row.status).toBe('TODO');
      expect(await TaskAssignmentHistory.count({ where: { taskId: row.id, fromEmployeeId: null } })).toBe(1);
    }
    const events = await NotificationOutbox.findAll({ where: { eventType: 'TASK_ASSIGNED' } });
    expect(events.map((event) => Number(event.aggregateId)).sort()).toEqual(copies.map((copy) => copy.id).sort());
    expect(await AuditLog.count({ where: { action: 'TASK_CREATED' } })).toBe(3);
  });

  it('one person in the list is an ordinary task (no group), and the old field still works', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    const res = await create(manager, { assigneeEmployeeIds: [eid(c.report)] });
    expect(res.status).toBe(201);
    expect(res.body.message).toBe('Task created.');
    expect(res.body.data.copies).toHaveLength(1);
    expect(res.body.data.copies).not.toBeNull();
    expect((await Task.findByPk(res.body.data.id)).groupTaskId).toBeNull();
    expect((await detail(manager, res.body.data.id)).data.copies).toBeNull();
    expect((await create(manager, { assigneeEmployeeId: eid(c.report) })).status).toBe(201);
  });

  it('all or nothing: one person the Manager may not assign stops everything, and the error says who', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    const res = await create(manager, { assigneeEmployeeIds: [eid(c.report), eid(c.peerReport)] });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe(
      `${c.peerReport.employee.displayName}: You can only assign tasks to yourself or people in your team.`,
    );
    expect(await Task.count()).toBe(0);
    expect(await NotificationOutbox.count({ where: { eventType: 'TASK_ASSIGNED' } })).toBe(0);

    await Employee.update({ status: 'INACTIVE' }, { where: { id: eid(c.indirect) } });
    const inactive = await create(manager, { assigneeEmployeeIds: [eid(c.report), eid(c.indirect)] });
    expect(inactive.status).toBe(400);
    expect(inactive.body.error.details[0]).toEqual({
      field: 'assigneeEmployeeIds',
      message: `${c.indirect.employee.displayName} is inactive.`,
    });
    expect(await Task.count()).toBe(0);
  });

  it('an Employee still picks only themselves, even with a forged list (matrix 3.3)', async () => {
    const employee = await signIn(app, { user: c.report.user });
    expect((await create(employee, { assigneeEmployeeIds: [eid(c.report), eid(c.manager)] })).status).toBe(403);
    expect((await create(employee, { assigneeEmployeeIds: [eid(c.peerReport)] })).status).toBe(403);
    expect(await Task.count()).toBe(0);
    // Their own task waits for their manager's approval (D-119).
    const own = await create(employee, { assigneeEmployeeIds: [eid(c.report)], approverEmployeeId: eid(c.manager) });
    expect(own.status).toBe(201);
    expect(own.body.data.status).toBe('PENDING_APPROVAL');
  });

  it('a project Lead gives a task to people outside the project: each one becomes a member (D-93, D-95)', async () => {
    const website = await project(c.manager, [c.report]);
    await send(admin, 'patch', `/api/v1/projects/${website.id}/members/${eid(c.report)}`).send({ memberRole: 'LEAD' });
    const lead = await signIn(app, { user: c.report.user });
    const res = await create(lead, {
      projectId: website.id,
      assigneeEmployeeIds: [eid(c.peerReport), eid(c.peerManager), eid(c.report)],
    });
    expect(res.status).toBe(201);
    const names = [c.peerReport, c.peerManager].map((person) => person.employee.displayName);
    expect(res.body.message).toBe(
      `3 tasks created, one for each person. ${names[0]} and ${names[1]} were added to the project.`,
    );
    expect(await ProjectMember.count({ where: { projectId: website.id } })).toBe(4);

    // Outside their own project, the same Employee is back to "only myself".
    expect((await create(lead, { assigneeEmployeeIds: [eid(c.report), eid(c.peerReport)] })).status).toBe(403);
  });

  it('checks the list itself: empty, repeated, too long, or sent together with the single field', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    const field = async (body) => (await create(manager, body)).body.error.details[0];
    expect(await field({ assigneeEmployeeIds: [] })).toMatchObject({ field: 'assigneeEmployeeIds' });
    expect(await field({ assigneeEmployeeIds: [eid(c.report), eid(c.report)] })).toEqual({
      field: 'assigneeEmployeeIds',
      message: 'Choose each person only once.',
    });
    expect(await field({ assigneeEmployeeIds: Array.from({ length: 26 }, (_, i) => i + 1) })).toEqual({
      field: 'assigneeEmployeeIds',
      message: 'Choose at most 25 people.',
    });
    expect(await field({ assigneeEmployeeId: eid(c.report), assigneeEmployeeIds: [eid(c.report)] })).toMatchObject({
      field: 'assigneeEmployeeIds',
    });
    expect(await Task.count()).toBe(0);
  });
});

describe('after creating (D-116, D-117)', () => {
  it('every copy lives on its own: completing, editing or reassigning one leaves the others', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    const res = await create(manager, { assigneeEmployeeIds: [eid(c.report), eid(c.indirect)] });
    const [first, second] = res.body.data.copies;

    const reportSession = await signIn(app, { user: c.report.user });
    const mine = (await detail(reportSession, first.id)).data;
    await send(reportSession, 'post', `/api/v1/tasks/${first.id}/transition`).send({
      toStatus: 'IN_PROGRESS',
      rowVersion: mine.rowVersion,
    });
    const other = (await detail(manager, second.id)).data;
    await send(manager, 'patch', `/api/v1/tasks/${second.id}`).send({ title: 'Renamed', rowVersion: other.rowVersion });
    await send(manager, 'post', `/api/v1/tasks/${second.id}/assign`).send({
      assigneeEmployeeId: eid(c.subManager),
      rowVersion: other.rowVersion + 1,
    });

    const [a, b] = await Task.findAll({ order: [['id', 'ASC']] });
    expect(a).toMatchObject({ status: 'IN_PROGRESS', title: 'Check the pricing page' });
    expect(b).toMatchObject({ status: 'TODO', title: 'Renamed' });
    expect(Number(b.assigneeEmployeeId)).toBe(eid(c.subManager));
    expect(Number(b.groupTaskId)).toBe(first.id); // still a copy of the same task
  });

  it('"Also assigned to" lists only the copies the viewer may see, and counts the others', async () => {
    const res = await create(admin, { assigneeEmployeeIds: [eid(c.report), eid(c.peerReport), eid(c.indirect)] });
    const [forReport, forPeer, forIndirect] = res.body.data.copies;

    // The Admin (the creator) sees every copy.
    const adminView = (await detail(admin, forReport.id)).data.copies;
    expect(adminView.items.map((copy) => copy.id)).toEqual(
      [forPeer, forIndirect]
        .sort((x, y) => x.assignee.displayName.localeCompare(y.assignee.displayName))
        .map((x) => x.id),
    );
    expect(adminView.hidden).toBe(0);
    expect(adminView.items[0]).toMatchObject({ taskNo: expect.any(String), status: 'TODO' });

    // The assignee sees their own task only: the others are counted, never named.
    const employee = await signIn(app, { user: c.report.user });
    const own = (await detail(employee, forReport.id)).data.copies;
    expect(own).toEqual({ items: [], hidden: 2 });
    expect(JSON.stringify(own)).not.toContain(c.peerReport.employee.displayName);

    // Their Manager sees the copies in the team (report, indirect), not the other team's.
    const manager = await signIn(app, { user: c.manager.user });
    const managerView = (await detail(manager, forReport.id)).data.copies;
    expect(managerView.items.map((copy) => copy.id)).toEqual([forIndirect.id]);
    expect(managerView.hidden).toBe(1);

    // And the other copies stay invisible as tasks too (D-30).
    expect((await employee.agent.get(`/api/v1/tasks/${forPeer.id}`)).status).toBe(404);
  });
});

describe('files chosen in the form (D-118)', () => {
  it('one upload with ?copies=all goes to every copy, stored once per task', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    const res = await create(manager, { assigneeEmployeeIds: [eid(c.report), eid(c.indirect), eid(c.subManager)] });
    const [first, ...others] = res.body.data.copies;
    const upload = await send(manager, 'post', `/api/v1/tasks/${first.id}/attachments?copies=all`).attach(
      'file',
      PNG,
      'mockup.png',
    );
    expect(upload.status).toBe(201);
    expect(upload.body.data.copiedTo).toBe(2);
    expect(upload.body.message).toBe('mockup.png attached (also to 2 other copies).');

    const files = await TaskAttachment.findAll({ order: [['id', 'ASC']] });
    expect(files.map((file) => Number(file.taskId))).toEqual([first.id, ...others.map((copy) => copy.id)]);
    expect(new Set(files.map((file) => file.storageKey)).size).toBe(3);

    // Removing it from one copy leaves the others.
    const removed = await send(manager, 'delete', `/api/v1/tasks/${others[0].id}/attachments/${files[1].id}`).send({});
    expect(removed.status).toBe(200);
    expect(await TaskAttachment.count({ where: { deletedAt: null } })).toBe(2);
  });

  it('never reaches a copy the uploader may not add files to; without ?copies=all only the one task gets it', async () => {
    const res = await create(admin, { assigneeEmployeeIds: [eid(c.report), eid(c.peerReport)] });
    const [forReport, forPeer] = res.body.data.copies;
    const employee = await signIn(app, { user: c.report.user });
    const upload = await send(employee, 'post', `/api/v1/tasks/${forReport.id}/attachments?copies=all`).attach(
      'file',
      PNG,
      'notes.png',
    );
    expect(upload.status).toBe(201);
    expect(upload.body.data.copiedTo).toBe(0);
    expect(await TaskAttachment.count({ where: { taskId: forPeer.id } })).toBe(0);

    await send(admin, 'post', `/api/v1/tasks/${forReport.id}/attachments`).attach('file', PNG, 'one.png');
    expect(await TaskAttachment.count({ where: { taskId: forPeer.id } })).toBe(0);
  });
});
