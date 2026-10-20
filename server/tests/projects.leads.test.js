import { Op } from 'sequelize';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, Notification, ProjectMember } from '../src/database/models/index.js';
import { dispatchOutbox } from '../src/jobs/outboxDispatcher.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/**
 * Project Leads (D-93 … D-97, D-102). The company (helpers.createCompany):
 * admin → manager → report, manager → subManager → indirect; admin → peerManager → peerReport.
 */
const app = buildApp();
let c;
let admin;
const eid = (person) => Number(person.employee.id);
const api = (path) => `/api/v1${path}`;

async function projectWith(owner, members = [], leads = []) {
  const res = await send(admin, 'post', api('/projects')).send({ name: 'Website', ownerEmployeeId: eid(owner) });
  for (const member of members) {
    await send(admin, 'post', api(`/projects/${res.body.data.id}/members`)).send({ employeeId: eid(member) });
  }
  for (const lead of leads) {
    await send(admin, 'post', api(`/projects/${res.body.data.id}/members`)).send({
      employeeId: eid(lead),
      memberRole: 'LEAD',
    });
  }
  return res.body.data;
}
const createTask = (session, body) => send(session, 'post', api('/tasks')).send({ title: 'A task', ...body });
const notificationsOf = (person, eventCode) =>
  Notification.findAll({ where: { recipientUserId: person.user.id, eventCode } });

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
});

describe('a project Lead assigns tasks to anyone (D-93, D-95)', () => {
  it('an Employee who leads the project gives a task to a Manager outside it, who is added as a Member', async () => {
    const project = await projectWith(c.manager, [], [c.report]);
    const lead = await signIn(app, { user: c.report.user });

    const res = await createTask(lead, { projectId: project.id, assigneeEmployeeId: eid(c.peerManager) });
    expect(res.status).toBe(201);
    expect(res.body.data.assignee.id).toBe(eid(c.peerManager));
    expect(res.body.message).toMatch(/was added to the project/);
    expect(res.body.data).not.toHaveProperty('addedToProject');

    const member = await ProjectMember.findOne({ where: { projectId: project.id, employeeId: eid(c.peerManager) } });
    expect(member.memberRole).toBe('MEMBER');
    const added = await AuditLog.findOne({ where: { action: 'PROJECT_MEMBER_ADDED', reason: { [Op.ne]: null } } });
    expect(added.reason).toMatch(/Added automatically/);

    await dispatchOutbox();
    expect(await notificationsOf(c.peerManager, 'TASK_ASSIGNED')).toHaveLength(1);
  });

  it('only inside the project they lead: elsewhere the normal assignment rules apply', async () => {
    const led = await projectWith(c.manager, [], [c.report]);
    const memberOnly = await projectWith(c.manager, [c.report]);
    const lead = await signIn(app, { user: c.report.user });

    expect((await createTask(lead, { projectId: memberOnly.id, assigneeEmployeeId: eid(c.peerReport) })).status).toBe(
      403,
    );
    expect((await createTask(lead, { assigneeEmployeeId: eid(c.peerReport) })).status).toBe(403);
    // While the led project is archived, the Lead has no special rights there either.
    await send(admin, 'post', api(`/projects/${led.id}/archive`));
    expect((await createTask(lead, { projectId: led.id, assigneeEmployeeId: eid(c.peerReport) })).status).toBe(400);
  });

  it('the Lead counts as the creator of every task in the project (D-97): reassign, approve, cancel', async () => {
    const project = await projectWith(c.peerManager, [c.peerReport], [c.report]);
    const peer = await signIn(app, { user: c.peerManager.user });
    const task = (await createTask(peer, { projectId: project.id, assigneeEmployeeId: eid(c.peerReport) })).body.data;
    const lead = await signIn(app, { user: c.report.user });

    const detail = (await lead.agent.get(api(`/tasks/${task.id}`))).body.data;
    expect(detail.can).toMatchObject({ update: true, assign: true });
    expect(detail.can.transitions.map((t) => t.to)).toContain('CANCELLED');

    const moved = await send(lead, 'post', api(`/tasks/${task.id}/assign`)).send({
      assigneeEmployeeId: eid(c.indirect),
      rowVersion: task.rowVersion,
    });
    expect(moved.status).toBe(200);
    expect(moved.body.message).toMatch(/added to the project/);

    // An ordinary member sees the task but may not change it (D-10).
    const member = await signIn(app, { user: c.peerReport.user });
    const seen = (await member.agent.get(api(`/tasks/${task.id}`))).body.data;
    expect(seen.can).toMatchObject({ update: false, assign: false });
  });

  it('offers project members first, then all other active employees, to a Lead only', async () => {
    const project = await projectWith(c.manager, [c.report], [c.subManager]);
    const lead = await signIn(app, { user: c.subManager.user });
    const options = (await lead.agent.get(api(`/tasks/assignee-options?projectId=${project.id}`))).body.data;
    const ids = (group) => options.filter((o) => o.group === group).map((o) => o.id);
    expect(ids('MEMBER').sort()).toEqual([c.manager, c.report, c.subManager].map(eid).sort());
    expect(ids('OTHER').sort()).toEqual([c.admin, c.indirect, c.peerManager, c.peerReport].map(eid).sort());
  });

  it('lists who may be added: anyone for a Lead, nobody who is already a member', async () => {
    const project = await projectWith(c.manager, [c.report]);
    const owner = await signIn(app, { user: c.manager.user });
    const ids = (await owner.agent.get(api(`/projects/${project.id}/member-options`))).body.data.map((p) => p.id);
    expect(ids.sort()).toEqual([c.admin, c.subManager, c.indirect, c.peerManager, c.peerReport].map(eid).sort());
    const member = await signIn(app, { user: c.report.user });
    expect((await member.agent.get(api(`/projects/${project.id}/member-options`))).status).toBe(403);
  });

  it('making someone a Lead notifies them, with a link to the project (D-102)', async () => {
    const project = await projectWith(c.manager, [c.report]);
    await send(admin, 'patch', api(`/projects/${project.id}/members/${eid(c.report)}`)).send({ memberRole: 'LEAD' });
    await dispatchOutbox();
    const [notification] = await notificationsOf(c.report, 'PROJECT_LEAD_ASSIGNED');
    expect(notification).toMatchObject({ entityType: 'project', entityId: String(project.id) });
    expect(notification.body).toMatch(/made you a Lead of this project/);
    // The owner made themselves Lead by creating the project as Admin's choice: they are told too.
    expect(await notificationsOf(c.manager, 'PROJECT_LEAD_ASSIGNED')).toHaveLength(1);
  });
});
