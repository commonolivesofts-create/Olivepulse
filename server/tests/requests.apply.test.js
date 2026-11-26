import { beforeEach, describe, expect, it } from 'vitest';
import {
  AttendancePunch,
  EmployeeShiftAssignment,
  Entity,
  HrRequest,
  LeaveLedgerEntry,
  LeaveType,
  Notification,
  RequestType,
  Shift,
} from '../src/database/models/index.js';
import { remindPending } from '../src/modules/requests/hrRequests.service.js';
import { localDate, addDays } from '../src/utils/workTime.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 12C — approved requests are applied; bulk decisions; reminders; overtime report (rows 123, 124, 127, 128). */
const app = buildApp();
const today = () => localDate(new Date(), 'Asia/Kolkata');
let c;
let admin;
let me;
let manager;
let oes;
let types;

const ask = (body) =>
  send(me, 'post', '/api/v1/hr-requests').send({ entityId: Number(oes.id), reason: 'Please', ...body });
const approve = (session, id) =>
  send(session, 'post', `/api/v1/hr-requests/${id}/decide`).send({ decision: 'APPROVE' });

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  for (const p of [c.manager, c.report]) {
    await send(admin, 'put', `/api/v1/employees/${p.employee.id}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });
    await send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
  }
  me = await signIn(app, { user: c.report.user });
  manager = await signIn(app, { user: c.manager.user });
  types = Object.fromEntries((await RequestType.findAll()).map((t) => [t.code, Number(t.id)]));
});

describe('applying approved requests (rows 123, 124)', () => {
  it('a regularization becomes manual punches; original punches are kept, voided', async () => {
    const day = addDays(today(), -1);
    await AttendancePunch.create({
      employeeId: c.report.employee.id,
      entityId: oes.id,
      attendanceDate: day,
      punchAt: new Date(`${day}T04:00:00Z`),
      punchType: 'IN',
      source: 'BIOMETRIC',
    });
    const r = (await ask({ requestTypeId: types.REGULARIZATION, fromDate: day, details: { outTime: '17:30' } })).body
      .data;
    const done = await approve(manager, r.id);
    expect(done.body.data).toMatchObject({ status: 'APPROVED', applied: true });
    expect(done.body.data.history.map((h) => h.action)).toEqual(['SUBMITTED', 'APPROVED', 'APPLIED']);
    const punches = await AttendancePunch.findAll({ where: { employeeId: c.report.employee.id, attendanceDate: day } });
    expect(punches.filter((p) => p.voidedAt === null).map((p) => [p.source, p.punchType])).toEqual([
      ['MANUAL', 'IN'],
      ['MANUAL', 'OUT'],
    ]);
    expect(punches.find((p) => p.source === 'BIOMETRIC').voidedAt).not.toBeNull(); // kept as evidence
  });

  it('a shift change becomes a temporary shift; a compensatory off credits leave once the leave type exists', async () => {
    const shift = await Shift.create({
      entityId: oes.id,
      code: 'LATE',
      name: 'Late shift',
      startTime: '12:00:00',
      endTime: '20:00:00',
      breakMinutes: 30,
      expectedMinutes: 450,
      minMinutes: 240,
      isOvernight: false,
      status: 'ACTIVE',
    });
    const change = (
      await ask({
        requestTypeId: types.SHIFT_CHANGE,
        fromDate: addDays(today(), 2),
        toDate: addDays(today(), 4),
        details: { shiftId: Number(shift.id) },
      })
    ).body.data;
    expect((await approve(manager, change.id)).body.data.applied).toBe(true);
    const temp = await EmployeeShiftAssignment.findOne({
      where: { employeeId: c.report.employee.id, assignmentType: 'TEMPORARY' },
    });
    expect(temp).toMatchObject({ effectiveFrom: addDays(today(), 2), effectiveTo: addDays(today(), 4) });

    const comp = (await ask({ requestTypeId: types.COMP_OFF, fromDate: addDays(today(), -3), details: { days: 1 } }))
      .body.data;
    const failed = await approve(manager, comp.id);
    expect(failed.body.data).toMatchObject({ status: 'APPROVED', applied: false, can: { apply: false } });
    expect(failed.body.data.history.at(-1)).toMatchObject({ action: 'APPLY_FAILED' });

    await LeaveType.create({
      entityId: oes.id,
      code: 'COMP_OFF',
      name: 'Compensatory off',
      isPaid: true,
      allowsHalfDay: true,
      countsNonWorkingDays: false,
      allowNegativeBalance: false,
      status: 'ACTIVE',
    });
    expect((await admin.agent.get(`/api/v1/hr-requests/${comp.id}`)).body.data.can.apply).toBe(true);
    const again = await send(admin, 'post', `/api/v1/hr-requests/${comp.id}/apply`);
    expect(again.body.data).toMatchObject({ appliedNow: true, applied: true });
    expect(await LeaveLedgerEntry.count({ where: { employeeId: c.report.employee.id, entryType: 'ADJUSTMENT' } })).toBe(
      1,
    );
    expect((await send(admin, 'post', `/api/v1/hr-requests/${comp.id}/apply`)).status).toBe(409); // only once
  });
});

describe('bulk, reminders, overtime report (rows 127, 128)', () => {
  it('bulk approves what the user may decide and reports the rest; reminds approvers; adds up overtime', async () => {
    const a = (await ask({ requestTypeId: types.OVERTIME, fromDate: addDays(today(), -1), details: { minutes: 60 } }))
      .body.data;
    const b = (await ask({ requestTypeId: types.OVERTIME, fromDate: addDays(today(), -2), details: { minutes: 30 } }))
      .body.data;
    const own = (
      await send(manager, 'post', '/api/v1/hr-requests').send({
        entityId: Number(oes.id),
        requestTypeId: types.OVERTIME,
        fromDate: addDays(today(), -1),
        details: { minutes: 45 },
        reason: 'Mine',
      })
    ).body.data;

    // A day later nobody has decided: the manager is reminded once that day.
    await HrRequest.sequelize.query('UPDATE hr_requests SET updated_at = :at WHERE id IN (:ids)', {
      replacements: { at: new Date(Date.now() - 2 * 86400000), ids: [a.id, b.id] },
    });
    const before = await Notification.count({ where: { recipientUserId: c.manager.user.id } });
    expect((await remindPending()).reminded).toBe(2);
    await remindPending();
    expect(await Notification.count({ where: { recipientUserId: c.manager.user.id } })).toBe(before + 2);

    const bulk = await send(manager, 'post', '/api/v1/hr-requests/bulk-decide').send({
      decision: 'APPROVE',
      items: [
        { source: 'HR', id: a.id },
        { source: 'HR', id: b.id },
        { source: 'HR', id: own.id },
      ],
    });
    expect(bulk.body.data).toMatchObject({ done: 2, failed: 1 });
    expect(bulk.body.data.results.find((r) => r.id === own.id).ok).toBe(false);
    const rejectNoReason = await send(manager, 'post', '/api/v1/hr-requests/bulk-decide').send({
      decision: 'REJECT',
      items: [{ source: 'HR', id: own.id }],
    });
    expect(rejectNoReason.status).toBe(400);

    const month = addDays(today(), -1).slice(0, 7);
    const report = (await admin.agent.get(`/api/v1/hr-requests/overtime?entityId=${oes.id}&month=${month}`)).body.data;
    const mine = report.people.find((p) => p.employee.id === Number(c.report.employee.id));
    const inMonth = [a, b].filter((r) => r.fromDate.startsWith(month));
    expect(mine.minutes).toBe(inMonth.reduce((s, r) => s + r.details.minutes, 0));
  });
});
