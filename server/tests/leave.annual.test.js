import { beforeEach, describe, expect, it } from 'vitest';
import {
  AuditLog,
  Entity,
  LeaveLedgerEntry,
  LeavePolicy,
  LeaveRequest,
  LeaveType,
} from '../src/database/models/index.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Enhancement stage 3: Annual Paid Leave — preview, allocation (no duplicates), per-person entitlement, balances. */
const app = buildApp();
let c;
let admin;
let oes;
const YEAR = 2026;

const preview = async () => (await admin.agent.get(`/api/v1/leave/annual?entityId=${oes.id}&year=${YEAR}`)).body.data;
const allocate = (confirm) =>
  send(admin, 'post', '/api/v1/leave/annual/allocate').send({ entityId: Number(oes.id), year: YEAR, confirm });
const row = (data, person) => data.rows.find((r) => r.employee.id === Number(person.employee.id));

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  for (const [p, from] of [
    [c.report, '2026-01-01'],
    [c.manager, '2026-01-01'],
    [c.indirect, '2026-07-15'],
  ]) {
    await send(admin, 'put', `/api/v1/employees/${p.employee.id}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });
    await send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: from,
    });
  }
});

describe('allocating Annual Paid Leave', () => {
  it('previews, needs confirmation, creates type and policy once, and never credits twice', async () => {
    const before = await preview();
    expect(before.leaveType).toMatchObject({ exists: false, code: 'ANNUAL', name: 'Annual Paid Leave' });
    expect(before.policy).toMatchObject({ exists: false, entitlementDays: 5, carryForwardMax: 0 });
    expect(row(before, c.report)).toMatchObject({ entitlementDays: 5, source: 'NEW', willAdd: 5, allocated: 0 });
    // Joined on 15 July: 6 months left of 12 → 2.5 days.
    expect(row(before, c.indirect)).toMatchObject({ willAdd: 2.5, firstDay: '2026-07-15' });

    const dry = await allocate(false);
    expect(dry.body.data.applied).toBe(false);
    expect(await LeaveType.count()).toBe(0);

    const done = await allocate(true);
    expect(done.status).toBe(200);
    expect(done.body.data.result).toMatchObject({ created: { type: true, policy: true }, credited: 3, days: 12.5 });
    const type = await LeaveType.findOne({ where: { code: 'ANNUAL' } });
    expect(type).toMatchObject({ isPaid: true, allowNegativeBalance: false });
    const policy = await LeavePolicy.findOne({ where: { leaveTypeId: type.id, employeeId: null } });
    expect(Number(policy.entitlementDays)).toBe(5);
    expect(Number(policy.carryForwardMax)).toBe(0);

    const again = await allocate(true);
    expect(again.body.data.result).toMatchObject({
      created: { type: false, policy: false },
      credited: 0,
      alreadyDone: 3,
    });
    expect(await LeaveLedgerEntry.count({ where: { leaveTypeId: type.id, entryType: 'ACCRUAL' } })).toBe(3);
    expect(row(again.body.data.preview, c.report)).toMatchObject({
      allocated: 5,
      willAdd: 0,
      entitlement: 5,
      remaining: 5,
    });
    expect(await AuditLog.count({ where: { action: 'ANNUAL_LEAVE_ALLOCATED' } })).toBe(2);
  });

  it('reuses an existing annual type and keeps its entitlement', async () => {
    const type = (
      await send(admin, 'post', '/api/v1/leave/types').send({
        entityId: Number(oes.id),
        code: 'AL',
        name: 'Annual leave',
      })
    ).body.data;
    await send(admin, 'post', '/api/v1/leave/policies').send({
      leaveTypeId: type.id,
      entitlementDays: 10,
      accrualCycle: 'YEARLY',
      effectiveFrom: '2026-01-01',
    });
    const done = (await allocate(true)).body.data;
    expect(done.result.created).toEqual({ type: false, policy: false });
    expect(await LeaveType.count()).toBe(1);
    expect(row(done.preview, c.report)).toMatchObject({ entitlementDays: 10, allocated: 10, source: 'ENTITY' });
  });

  it('needs the leave admin permissions and a year that has started', async () => {
    const me = await signIn(app, { user: c.report.user });
    expect((await me.agent.get(`/api/v1/leave/annual?entityId=${oes.id}&year=${YEAR}`)).status).toBe(403);
    expect((await admin.agent.get(`/api/v1/leave/annual?year=${YEAR}`)).status).toBe(400);
    const future = await send(admin, 'post', '/api/v1/leave/annual/allocate').send({
      entityId: Number(oes.id),
      year: 2099,
      confirm: true,
    });
    expect(future.status).toBe(400);
  });
});

describe('one person’s entitlement and the balances view', () => {
  it('previews the change, then saves an override and an adjustment; pending is reserved', async () => {
    await allocate(true);
    const body = {
      entityId: Number(oes.id),
      year: YEAR,
      employeeId: Number(c.report.employee.id),
      entitlementDays: 7,
      reason: 'Agreed in contract',
    };
    const plan = await send(admin, 'post', '/api/v1/leave/annual/entitlement').send(body);
    expect(plan.body.data).toMatchObject({ applied: false, plan: { current: 5, change: 2, balanceAfter: 7 } });
    expect(await LeavePolicy.count({ where: { employeeId: c.report.employee.id } })).toBe(0);

    const saved = await send(admin, 'post', '/api/v1/leave/annual/entitlement').send({ ...body, confirm: true });
    expect(saved.body.data.applied).toBe(true);
    expect(await LeavePolicy.count({ where: { employeeId: c.report.employee.id } })).toBe(1);
    expect(await LeaveLedgerEntry.count({ where: { employeeId: c.report.employee.id, entryType: 'ADJUSTMENT' } })).toBe(
      1,
    );

    const type = await LeaveType.findOne({ where: { code: 'ANNUAL' } });
    await LeaveRequest.create({
      requestNo: 'LV-TEST-1',
      employeeId: c.report.employee.id,
      entityId: oes.id,
      leaveTypeId: type.id,
      fromDate: '2026-12-10',
      toDate: '2026-12-10',
      units: 1,
      isPaid: true,
      reason: 'Family',
      status: 'PENDING',
    });
    const me = await signIn(app, { user: c.report.user });
    const balances = (await me.agent.get(`/api/v1/leave/balances?entityId=${oes.id}&year=${YEAR}`)).body.data;
    expect(balances.leaveYear).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(balances.types.find((t) => t.leaveType.code === 'ANNUAL')).toMatchObject({
      entitlement: 7,
      usedDays: 0,
      pending: 1,
      remaining: 6,
    });
  });

  it('refuses a change that would make the balance negative', async () => {
    await allocate(true);
    const type = await LeaveType.findOne({ where: { code: 'ANNUAL' } });
    await LeaveLedgerEntry.create({
      employeeId: c.manager.employee.id,
      entityId: oes.id,
      leaveTypeId: type.id,
      entryType: 'USE',
      units: -4,
      effectiveDate: '2026-03-02',
    });
    const res = await send(admin, 'post', '/api/v1/leave/annual/entitlement').send({
      entityId: Number(oes.id),
      year: YEAR,
      employeeId: Number(c.manager.employee.id),
      entitlementDays: 1,
      reason: 'Reduce',
      confirm: true,
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NEGATIVE_BALANCE');
  });
});
