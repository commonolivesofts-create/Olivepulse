import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, EmployeeType, Entity, EmploymentStatus } from '../src/database/models/index.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 11A — organisation masters (rows 13–20, 22). */
const app = buildApp();
let c;
let admin;
let oes;
let ospl;

const create = (kind, body) => send(admin, 'post', `/api/v1/org/${kind}`).send(body);
const update = (kind, id, body) => send(admin, 'patch', `/api/v1/org/${kind}/${id}`).send(body);
const list = (kind, query = '') => admin.agent.get(`/api/v1/org/${kind}?${query}`);

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  ospl = await Entity.findOne({ where: { code: 'OSPL' } });
});

describe('starter lists (decision 1)', () => {
  it('every entity starts with the standard employee types; statuses are company-wide and mapped', async () => {
    expect(await EmployeeType.count({ where: { entityId: oes.id } })).toBe(5);
    expect(await EmployeeType.count({ where: { entityId: ospl.id } })).toBe(5);
    const statuses = (await list('employment-statuses')).body.data;
    expect(statuses.find((s) => s.code === 'RELIEVED')).toMatchObject({ countsAsActive: false, isSystem: true });
    expect(
      (await update('employment-statuses', statuses.find((s) => s.code === 'ACTIVE').id, { status: 'INACTIVE' }))
        .status,
    ).toBe(409);
    expect(
      (await update('employment-statuses', statuses.find((s) => s.code === 'NOTICE').id, { code: 'NOTE' })).status,
    ).toBe(400);

    const created = await send(admin, 'post', '/api/v1/entities').send({
      code: 'NEW',
      name: 'New entity',
      entityType: 'COMPANY',
      timezone: 'Asia/Kolkata',
    });
    expect(await EmployeeType.count({ where: { entityId: created.body.data.id } })).toBe(5);
  });
});

describe('per-entity masters (rows 13, 15, 16, 18, 19)', () => {
  it('codes are unique within an entity, not across entities; search and status filter work', async () => {
    expect(
      (await create('locations', { entityId: Number(oes.id), code: 'main', name: 'Main campus', address: 'Road 1' }))
        .status,
    ).toBe(201);
    expect((await create('locations', { entityId: Number(oes.id), code: 'MAIN', name: 'Again' })).status).toBe(409);
    expect((await create('locations', { entityId: Number(ospl.id), code: 'MAIN', name: 'Office' })).status).toBe(201);
    const g = await create('grades', {
      entityId: Number(oes.id),
      code: 'G1',
      name: 'Grade one',
      description: 'Entry level',
    });
    await update('grades', g.body.data.id, { status: 'INACTIVE' });
    expect((await list('grades', `entityId=${oes.id}&status=ACTIVE`)).body.data).toEqual([]);
    expect((await list('locations', `entityId=${oes.id}&q=campus`)).body.data).toHaveLength(1);
    expect((await list('locations')).status).toBe(400); // entity required
    expect(await AuditLog.count({ where: { action: 'ORG_MASTER_CREATED' } })).toBe(3);
  });
});

describe('departments (row 14)', () => {
  it('a tree with an optional manager; no loops, no inactive parent, no deactivating a parent in use', async () => {
    const dept = (body) => create('departments', { entityId: Number(oes.id), ...body });
    const academics = (await dept({ code: 'ACAD', name: 'Academics' })).body.data;
    const science = (await dept({ code: 'SCI', name: 'Science', parentDepartmentId: academics.id })).body.data;
    expect(science.parent).toMatchObject({ code: 'ACAD' });
    const loop = await update('departments', academics.id, { parentDepartmentId: science.id });
    expect(loop.body.error.details[0].message).toMatch(/loop/);
    expect((await update('departments', academics.id, { status: 'INACTIVE' })).status).toBe(409);

    // The manager must belong to the entity.
    const noManager = await dept({ code: 'ADM', name: 'Admin', managerEmployeeId: Number(c.report.employee.id) });
    expect(noManager.body.error.details[0].field).toBe('managerEmployeeId');
    await send(admin, 'post', `/api/v1/employees/${c.report.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
    const withManager = await dept({ code: 'ADM', name: 'Admin', managerEmployeeId: Number(c.report.employee.id) });
    expect(withManager.body.data.manager.id).toBe(Number(c.report.employee.id));

    await update('departments', science.id, { status: 'INACTIVE' });
    const underInactive = await dept({ code: 'BIO', name: 'Biology', parentDepartmentId: science.id });
    expect(underInactive.body.error.details[0].message).toMatch(/inactive/);
    // A department of another entity cannot be a parent or a designation's department.
    const other = await create('designations', {
      entityId: Number(ospl.id),
      code: 'T',
      name: 'Teacher',
      departmentId: academics.id,
    });
    expect(other.body.error.details[0].field).toBe('departmentId');
  });
});

describe('document types and access (rows 20, 22)', () => {
  it('company-wide document types; only org_masters permission can see or change masters', async () => {
    const doc = await create('document-types', { code: 'PAN', name: 'PAN card', hrOnly: true, required: true });
    expect(doc.body.data).toMatchObject({ hrOnly: true, required: true, hasExpiry: false, employeeCanUpload: false });
    const manager = await signIn(app, { user: c.manager.user });
    expect((await manager.agent.get('/api/v1/org/document-types')).status).toBe(403);
    expect((await admin.agent.get('/api/v1/org/unknown')).status).toBe(400);
    expect(await EmploymentStatus.count()).toBe(6);
  });
});
