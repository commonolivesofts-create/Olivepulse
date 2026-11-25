import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, Entity, LeaveLedgerEntry } from '../src/database/models/index.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 8A — leave types, policies, overrides, ledger, opening balances and adjustments (rows 109–116, 120). */
const app = buildApp();
let c;
let admin;
let oes;
let casual;

const createType = (body) =>
  send(admin, 'post', '/api/v1/leave/types').send({
    entityId: Number(oes.id),
    code: 'CL',
    name: 'Casual leave',
    ...body,
  });
const createPolicy = (body) =>
  send(admin, 'post', '/api/v1/leave/policies').send({
    leaveTypeId: casual.id,
    entitlementDays: 12,
    accrualCycle: 'MONTHLY',
    effectiveFrom: '2026-01-01',
    ...body,
  });
const opening = (body) =>
  send(admin, 'post', '/api/v1/leave/balances/opening').send({
    leaveTypeId: casual.id,
    employeeId: Number(c.report.employee.id),
    year: 2026,
    units: 5,
    reason: 'Carried from the old system',
    ...body,
  });
const adjust = (body) =>
  send(admin, 'post', '/api/v1/leave/balances/adjust').send({
    leaveTypeId: casual.id,
    employeeId: Number(c.report.employee.id),
    date: '2026-06-01',
    reason: 'Correction agreed with HR',
    ...body,
  });
const balances = (session, employee = c.report) =>
  session.agent.get(`/api/v1/leave/balances?entityId=${oes.id}&year=2026&employeeId=${employee.employee.id}`);
const hrmsOn = (person) =>
  send(admin, 'put', `/api/v1/employees/${person.employee.id}/module-access`).send({
    tasksEnabled: true,
    hrmsEnabled: true,
  });

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  casual = (await createType()).body.data;
  for (const p of [c.report, c.manager, c.peerReport]) {
    await send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
  }
});

describe('leave types and policies (rows 109–112)', () => {
  it('creates a type with a unique code per entity, and audits', async () => {
    expect(casual).toMatchObject({ code: 'CL', isPaid: true, allowsHalfDay: true, countsNonWorkingDays: false });
    expect((await createType({ code: 'cl' })).status).toBe(409);
    expect(await AuditLog.count({ where: { action: 'LEAVE_TYPE_CREATED' } })).toBe(1);
  });

  it('one active policy per type and scope; overrides for one person; paid override only for a person', async () => {
    expect((await createPolicy()).status).toBe(201);
    expect((await createPolicy({ effectiveFrom: '2026-06-01' })).body.error.code).toBe('POLICY_OVERLAP');
    const override = await createPolicy({
      employeeId: Number(c.report.employee.id),
      entitlementDays: 15,
      isPaidOverride: false,
    });
    expect(override.status).toBe(201);
    expect(override.body.data).toMatchObject({ entitlementDays: 15, isPaidOverride: false });
    const entityPaid = await createPolicy({ isPaidOverride: false, effectiveFrom: '2030-01-01' });
    expect(entityPaid.body.error.details[0].field).toBe('isPaidOverride');
    expect((await createPolicy({ entitlementDays: 1.25, effectiveFrom: '2030-01-01' })).status).toBe(400);
    const outsider = await createPolicy({ employeeId: Number(c.indirect.employee.id) });
    expect(outsider.body.error.details[0].field).toBe('employeeId');
  });
});

describe('ledger and balances (rows 114–116, 120)', () => {
  it('opening once per year, adjustments with a reason, balance = sum of entries', async () => {
    expect((await opening()).status).toBe(201);
    expect((await opening({ units: 7 })).body.error.code).toBe('OPENING_EXISTS');
    expect((await adjust({ units: 1.5 })).status).toBe(200);
    expect((await adjust({ units: -2 })).status).toBe(200);

    const res = await balances(admin);
    expect(res.body.data.types[0]).toMatchObject({ opening: 5, adjusted: -0.5, balance: 4.5 });
    expect(await LeaveLedgerEntry.count()).toBe(3);
    const ledger = await admin.agent.get(
      `/api/v1/leave/ledger?entityId=${oes.id}&year=2026&employeeId=${c.report.employee.id}&leaveTypeId=${casual.id}`,
    );
    expect(ledger.body.data.map((e) => e.entryType)).toEqual(['ADJUSTMENT', 'ADJUSTMENT', 'OPENING']);
    expect(ledger.body.data[2].reason).toBe('Carried from the old system');
  });

  it('refuses a negative balance unless the type allows it; needs a reason', async () => {
    await opening({ units: 1 });
    const res = await adjust({ units: -2 });
    expect(res.body.error.code).toBe('NEGATIVE_BALANCE');
    expect((await adjust({ units: 1, reason: '' })).status).toBe(400);
    await send(admin, 'patch', `/api/v1/leave/types/${casual.id}`).send({ allowNegativeBalance: true });
    expect((await adjust({ units: -2 })).status).toBe(200);
  });

  it('balances of another year are separate', async () => {
    await opening();
    await opening({ year: 2027, units: 3 });
    const res = await admin.agent.get(
      `/api/v1/leave/balances?entityId=${oes.id}&year=2027&employeeId=${c.report.employee.id}`,
    );
    expect(res.body.data.types[0].balance).toBe(3);
  });
});

describe('visibility', () => {
  beforeEach(() => opening());

  it('an employee sees only their own balances and cannot adjust', async () => {
    await hrmsOn(c.report);
    const employee = await signIn(app, { user: c.report.user });
    const own = await employee.agent.get(`/api/v1/leave/balances?entityId=${oes.id}&year=2026`);
    expect(own.body.data.types[0].balance).toBe(5);
    expect((await balances(employee, c.peerReport)).status).toBe(404);
    expect((await send(employee, 'post', '/api/v1/leave/balances/adjust').send({})).status).toBe(403);
  });

  it('a manager sees the team grid of their people only', async () => {
    await hrmsOn(c.manager);
    const manager = await signIn(app, { user: c.manager.user });
    const team = await manager.agent.get(`/api/v1/leave/balances/team?entityId=${oes.id}&year=2026`);
    expect(team.body.data.rows.map((r) => r.employee.id).sort()).toEqual(
      [Number(c.manager.employee.id), Number(c.report.employee.id)].sort(),
    );
    expect(team.body.data.rows.find((r) => r.employee.id === Number(c.report.employee.id)).balances[casual.id]).toBe(5);
    expect((await balances(manager, c.peerReport)).status).toBe(404);
  });
});
