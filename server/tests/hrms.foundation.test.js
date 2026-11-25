import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, Entity } from '../src/database/models/index.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 7A — entities, module access and entity assignments (spreadsheet rows 1–5, 8, 29). */
const app = buildApp();
let c;
let admin;
let oes;
let ospl;

const setModules = (session, person, body) =>
  send(session, 'put', `/api/v1/employees/${person.employee.id}/module-access`).send(body);
const assign = (session, person, body) =>
  send(session, 'post', `/api/v1/employees/${person.employee.id}/entity-assignments`).send(body);

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  ospl = await Entity.findOne({ where: { code: 'OSPL' } });
});

describe('seeded entities', () => {
  it('has the two entities of the group in Asia/Kolkata', async () => {
    const res = await admin.agent.get('/api/v1/entities');
    expect(res.status).toBe(200);
    expect(res.body.data.map((e) => [e.code, e.timezone, e.assignedCount])).toEqual([
      ['OES', 'Asia/Kolkata', 0],
      ['OSPL', 'Asia/Kolkata', 0],
    ]);
  });
});

describe('entity master (row 8)', () => {
  it('creates with an upper-case unique code and audits', async () => {
    const res = await send(admin, 'post', '/api/v1/entities').send({
      code: 'new-1',
      name: 'New entity',
      entityType: 'OTHER',
      timezone: 'Asia/Kolkata',
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ code: 'NEW-1', status: 'ACTIVE' });
    expect(await AuditLog.count({ where: { action: 'ENTITY_CREATED' } })).toBe(1);

    const dup = await send(admin, 'post', '/api/v1/entities').send({
      code: 'oes',
      name: 'Dup',
      entityType: 'OTHER',
      timezone: 'UTC',
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error.details[0].field).toBe('code');
  });

  it('rejects an unknown time zone', async () => {
    const res = await send(admin, 'post', '/api/v1/entities').send({
      code: 'X',
      name: 'X',
      entityType: 'OTHER',
      timezone: 'Mars/Base',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].field).toBe('timezone');
  });

  it('refuses to deactivate an entity with active assignments', async () => {
    await assign(admin, c.report, { entityId: Number(oes.id), isPrimary: true, effectiveFrom: '2026-01-01' });
    const res = await send(admin, 'patch', `/api/v1/entities/${oes.id}`).send({ status: 'INACTIVE' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ENTITY_IN_USE');
    const ok = await send(admin, 'patch', `/api/v1/entities/${ospl.id}`).send({ status: 'INACTIVE' });
    expect(ok.status).toBe(200);
  });

  it('is Admin-only by default', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    expect((await manager.agent.get('/api/v1/entities')).status).toBe(403);
  });
});

describe('module access (row 3)', () => {
  it('HRMS is off by default; turning it on gives hrms.view, turning Tasks off removes task permissions', async () => {
    let employee = await signIn(app, { user: c.report.user });
    expect(employee.me.modules).toEqual({ tasks: true, hrms: false });
    expect(employee.me.permissions).not.toContain('hrms.view');
    expect((await employee.agent.get('/api/v1/hrms/context')).status).toBe(403);

    const res = await setModules(admin, c.report, { tasksEnabled: false, hrmsEnabled: true });
    expect(res.status).toBe(200);
    expect(await AuditLog.count({ where: { action: 'MODULE_ACCESS_CHANGED' } })).toBe(1);
    // Without Tasks there are no daily updates: exempted automatically, and audited.
    await c.report.employee.reload();
    expect(c.report.employee.dailyRequirementOverride).toBe('EXEMPT');
    expect(await AuditLog.count({ where: { action: 'REPORT_POLICY_CHANGED' } })).toBe(1);

    // Rights are re-read on every request: the API enforces the change immediately.
    expect((await employee.agent.get('/api/v1/tasks')).status).toBe(403);
    employee = await signIn(app, { user: c.report.user });
    expect(employee.me.modules).toEqual({ tasks: false, hrms: true });
    expect(employee.me.permissions).toContain('hrms.view');
    expect(employee.me.permissions.some((k) => k.startsWith('tasks.'))).toBe(false);
  });

  it('needs at least one module, and Admins are fixed', async () => {
    expect((await setModules(admin, c.report, { tasksEnabled: false, hrmsEnabled: false })).status).toBe(400);
    const res = await setModules(admin, c.admin, { tasksEnabled: true, hrmsEnabled: false });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ADMIN_MODULES_FIXED');
    expect(admin.me.modules).toEqual({ tasks: true, hrms: true });
  });

  it('cannot be changed by a Manager', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    expect((await setModules(manager, c.report, { tasksEnabled: true, hrmsEnabled: true })).status).toBe(403);
  });
});

describe('entity assignments (row 29) and the entity selector (row 4)', () => {
  it('allows one primary at a time and no overlap in one entity; ending keeps history', async () => {
    const first = await assign(admin, c.report, {
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
    expect(first.status).toBe(201);

    const sameEntity = await assign(admin, c.report, { entityId: Number(oes.id), effectiveFrom: '2026-06-01' });
    expect(sameEntity.body.error.code).toBe('ASSIGNMENT_OVERLAP');

    const secondPrimary = await assign(admin, c.report, {
      entityId: Number(ospl.id),
      isPrimary: true,
      effectiveFrom: '2026-06-01',
    });
    expect(secondPrimary.body.error.code).toBe('PRIMARY_OVERLAP');

    const additional = await assign(admin, c.report, { entityId: Number(ospl.id), effectiveFrom: '2026-06-01' });
    expect(additional.status).toBe(201);
    expect(additional.body.data.assignments).toHaveLength(2);

    const oesRow = additional.body.data.assignments.find((a) => a.entity.code === 'OES');
    const ended = await send(admin, 'post', `/api/v1/entity-assignments/${oesRow.id}/end`).send({
      effectiveTo: '2026-03-31',
    });
    expect(ended.status).toBe(200);
    expect(ended.body.data.assignments.find((a) => a.id === oesRow.id)).toMatchObject({
      effectiveTo: '2026-03-31',
      current: false,
    });
    // After the end date a new primary is fine.
    const later = await assign(admin, c.report, {
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-04-01',
    });
    expect(later.status).toBe(201);
  });

  it('an employee sees only their own entities; another entity is not found', async () => {
    await setModules(admin, c.report, { tasksEnabled: true, hrmsEnabled: true });
    await assign(admin, c.report, { entityId: Number(ospl.id), isPrimary: true, effectiveFrom: '2026-01-01' });
    const employee = await signIn(app, { user: c.report.user });

    const ctx = await employee.agent.get('/api/v1/hrms/context');
    expect(ctx.body.data).toMatchObject({ defaultEntityId: Number(ospl.id), groupView: false });
    expect(ctx.body.data.entities.map((e) => e.code)).toEqual(['OSPL']);

    const home = await employee.agent.get(`/api/v1/hrms/home?entityId=${ospl.id}`);
    expect(home.status).toBe(200);
    expect(home.body.data.summary).toBeNull();
    expect(home.body.data.myAssignments[0]).toMatchObject({ isPrimary: true, current: true });

    expect((await employee.agent.get(`/api/v1/hrms/home?entityId=${oes.id}`)).status).toBe(404);
  });

  it('the Admin home shows real counts for the entity', async () => {
    await setModules(admin, c.report, { tasksEnabled: true, hrmsEnabled: true });
    await assign(admin, c.report, { entityId: Number(oes.id), isPrimary: true, effectiveFrom: '2026-01-01' });
    const home = await admin.agent.get(`/api/v1/hrms/home?entityId=${oes.id}`);
    expect(home.body.data.summary).toEqual({
      assignedEmployees: 1,
      withHrmsAccess: 1,
      unassignedEmployees: 6, // the six other people of the test company
    });
  });
});
