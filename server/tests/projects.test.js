import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, ProjectMember, Role } from '../src/database/models/index.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

const app = buildApp();
let c;
let admin;

const create = (session, body) => send(session, 'post', '/api/v1/projects').send({ name: 'Website relaunch', ...body });
const addMember = (session, projectId, employee, memberRole) =>
  send(session, 'post', `/api/v1/projects/${projectId}/members`).send({
    employeeId: Number(employee.employee.id),
    ...(memberRole ? { memberRole } : {}),
  });

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
});

describe('creating projects (PRJ-001)', () => {
  it('suggests PRJ-0001, adds the owner as Lead member and audits', async () => {
    const res = await create(admin, { ownerEmployeeId: Number(c.manager.employee.id), priority: 'HIGH' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      projectCode: 'PRJ-0001',
      status: 'PLANNED',
      priority: 'HIGH',
      archived: false,
      owner: { id: Number(c.manager.employee.id) },
      memberCount: 1,
    });
    expect(res.body.data.members).toEqual([
      expect.objectContaining({ employeeId: Number(c.manager.employee.id), memberRole: 'LEAD', isOwner: true }),
    ]);
    expect(await AuditLog.count({ where: { action: 'PROJECT_CREATED' } })).toBe(1);

    const next = await admin.agent.get('/api/v1/projects/next-code');
    expect(next.body.data.nextProjectCode).toBe('PRJ-0002');
  });

  it('rejects a duplicate code, an Employee-role owner and a due date before the start', async () => {
    await create(admin, { projectCode: 'WEB-1' });
    expect((await create(admin, { projectCode: 'WEB-1' })).status).toBe(409);

    const employeeOwner = await create(admin, { ownerEmployeeId: Number(c.report.employee.id) });
    expect(employeeOwner.status).toBe(400);
    expect(employeeOwner.body.error.details[0].field).toBe('ownerEmployeeId');

    const dates = await create(admin, { plannedStartOn: '2026-12-01', dueOn: '2026-11-01' });
    expect(dates.status).toBe(400);
    expect(dates.body.error.details[0].field).toBe('dueOn');
  });

  it('is Admin-only by default (D-4); a Manager granted the permission becomes the owner', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    expect((await create(manager, {})).status).toBe(403);

    // Grant projects.create to Managers directly in the database (the matrix UI is tested in access tests).
    const role = await Role.findOne({ where: { code: 'MANAGER' } });
    const [[permission]] = await role.sequelize.query(
      "SELECT p.id FROM permissions p JOIN resources r ON r.id = p.resource_id WHERE r.code = 'projects' AND p.action_code = 'create'",
    );
    await role.sequelize.query('INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)', {
      replacements: [role.id, permission.id],
    });

    const managerAgain = await signIn(app, { user: c.manager.user });
    const res = await create(managerAgain, {});
    expect(res.status).toBe(201);
    expect(res.body.data.owner.id).toBe(Number(c.manager.employee.id));
    expect((await create(managerAgain, { ownerEmployeeId: Number(c.admin.employee.id) })).status).toBe(403);
  });
});

describe('who sees which project (D-27)', () => {
  it('Employees see projects they belong to; Managers see projects their team is in; others get 404', async () => {
    const teamProject = (await create(admin, { name: 'Team project', ownerEmployeeId: Number(c.admin.employee.id) }))
      .body.data;
    await addMember(admin, teamProject.id, c.indirect); // indirect report of manager
    const peerProject = (
      await create(admin, { name: 'Peer project', ownerEmployeeId: Number(c.peerManager.employee.id) })
    ).body.data;

    const manager = await signIn(app, { user: c.manager.user });
    const managerList = await manager.agent.get('/api/v1/projects');
    expect(managerList.body.data.map((p) => p.name)).toEqual(['Team project']);
    expect((await manager.agent.get(`/api/v1/projects/${peerProject.id}`)).status).toBe(404);

    const indirect = await signIn(app, { user: c.indirect.user });
    expect((await indirect.agent.get('/api/v1/projects')).body.data.map((p) => p.name)).toEqual(['Team project']);
    const report = await signIn(app, { user: c.report.user });
    expect((await report.agent.get('/api/v1/projects')).body.data).toEqual([]);
    expect((await report.agent.get(`/api/v1/projects/${teamProject.id}`)).status).toBe(404);

    expect((await admin.agent.get('/api/v1/projects')).body.meta.total).toBe(2);
  });

  it('members cannot change a project they do not own', async () => {
    const project = (await create(admin, {})).body.data;
    await addMember(admin, project.id, c.manager);
    const manager = await signIn(app, { user: c.manager.user });
    const detail = await manager.agent.get(`/api/v1/projects/${project.id}`);
    expect(detail.body.data.can).toMatchObject({ update: false, manageMembers: false, archive: false });
    expect((await send(manager, 'patch', `/api/v1/projects/${project.id}`).send({ name: 'Mine now' })).status).toBe(
      403,
    );

    const employee = await signIn(app, { user: c.report.user });
    expect((await send(employee, 'patch', `/api/v1/projects/${project.id}`).send({ name: 'X' })).status).toBe(403);
  });
});

describe('editing, owner and archive (PRJ-001, PRJ-004)', () => {
  it('owner Manager edits details but not code or owner; Admin changes owner and the new owner becomes Lead', async () => {
    const project = (await create(admin, { ownerEmployeeId: Number(c.manager.employee.id) })).body.data;
    const manager = await signIn(app, { user: c.manager.user });

    const edit = await send(manager, 'patch', `/api/v1/projects/${project.id}`).send({
      status: 'ACTIVE',
      name: 'Relaunch',
    });
    expect(edit.status).toBe(200);
    expect(edit.body.data).toMatchObject({ status: 'ACTIVE', name: 'Relaunch' });
    expect((await send(manager, 'patch', `/api/v1/projects/${project.id}`).send({ projectCode: 'X-1' })).status).toBe(
      403,
    );

    const owner = await send(admin, 'patch', `/api/v1/projects/${project.id}`).send({
      ownerEmployeeId: Number(c.peerManager.employee.id),
    });
    expect(owner.status).toBe(200);
    const roles = Object.fromEntries(owner.body.data.members.map((m) => [m.employeeId, m.memberRole]));
    expect(roles[Number(c.peerManager.employee.id)]).toBe('LEAD');
    expect(roles[Number(c.manager.employee.id)]).toBe('LEAD');
    expect(await AuditLog.count({ where: { action: 'PROJECT_OWNER_CHANGED' } })).toBe(1);
  });

  it('archived projects are hidden by default, read-only, and can be restored', async () => {
    const project = (await create(admin, {})).body.data;
    const archived = await send(admin, 'post', `/api/v1/projects/${project.id}/archive`);
    expect(archived.body.data.archived).toBe(true);

    expect((await admin.agent.get('/api/v1/projects')).body.data).toEqual([]);
    expect((await admin.agent.get('/api/v1/projects?archived=archived')).body.data).toHaveLength(1);

    const blocked = await send(admin, 'patch', `/api/v1/projects/${project.id}`).send({ name: 'X' });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('PROJECT_ARCHIVED');
    expect((await addMember(admin, project.id, c.report)).status).toBe(409);

    const restored = await send(admin, 'post', `/api/v1/projects/${project.id}/restore`);
    expect(restored.body.data.archived).toBe(false);
    expect(await AuditLog.count({ where: { action: ['PROJECT_ARCHIVED', 'PROJECT_RESTORED'] } })).toBe(2);
  });
});

describe('members (PRJ-002)', () => {
  it('the owner (always a Lead) adds anyone as Member; only Admins make Leads; duplicates and the owner are protected', async () => {
    const project = (await create(admin, { ownerEmployeeId: Number(c.manager.employee.id) })).body.data;
    const manager = await signIn(app, { user: c.manager.user });

    // D-94: making someone a Lead gives power over the project's tasks, so only Admins may do it.
    const lead = await addMember(manager, project.id, c.indirect, 'LEAD');
    expect(lead.status).toBe(403);
    const ok = await addMember(manager, project.id, c.indirect);
    expect(ok.status).toBe(200);
    expect(ok.body.data.memberCount).toBe(2);
    expect((await addMember(manager, project.id, c.indirect)).status).toBe(409);

    // D-93: the owner is a Lead, and Leads may bring in anyone — not only their own team (D-4 no longer limits them).
    expect((await addMember(manager, project.id, c.peerReport)).status).toBe(200);

    const removeOwner = await send(
      manager,
      'delete',
      `/api/v1/projects/${project.id}/members/${c.manager.employee.id}`,
    );
    expect(removeOwner.body.error.code).toBe('CANNOT_REMOVE_OWNER');
    const roleUrl = (person) => `/api/v1/projects/${project.id}/members/${person.employee.id}`;
    expect((await send(manager, 'patch', roleUrl(c.indirect)).send({ memberRole: 'LEAD' })).status).toBe(403);
    expect((await send(admin, 'patch', roleUrl(c.manager)).send({ memberRole: 'MEMBER' })).status).toBe(400);
    expect((await send(admin, 'patch', roleUrl(c.indirect)).send({ memberRole: 'LEAD' })).status).toBe(200);
    // A Lead can only be removed by an Admin; a Member by the owner.
    expect((await send(manager, 'delete', roleUrl(c.indirect))).status).toBe(403);
    expect((await send(manager, 'delete', roleUrl(c.peerReport))).status).toBe(200);
    expect((await send(admin, 'delete', roleUrl(c.indirect))).status).toBe(200);
    expect(await ProjectMember.count({ where: { projectId: project.id } })).toBe(1);

    const actions = (await AuditLog.findAll({ where: { resourceType: 'project' } })).map((a) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining(['PROJECT_MEMBER_ADDED', 'PROJECT_MEMBER_ROLE_CHANGED', 'PROJECT_MEMBER_REMOVED']),
    );
  });

  it('a project history is available in the audit log', async () => {
    const project = (await create(admin, {})).body.data;
    await addMember(admin, project.id, c.report);
    const res = await admin.agent.get(`/api/v1/admin/audit?resourceType=project&resourceId=${project.id}`);
    expect(res.body.data.map((row) => row.action)).toEqual(['PROJECT_MEMBER_ADDED', 'PROJECT_CREATED']);
    expect(res.body.data[0].resource).toMatchObject({ label: 'Website relaunch', projectId: project.id });
  });
});
