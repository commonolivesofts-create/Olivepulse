import { beforeEach, describe, expect, it } from 'vitest';
import {
  AttendanceDay,
  AttendanceDayRevision,
  AttendancePunch,
  AuditLog,
  Entity,
} from '../src/database/models/index.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 7D — manual entry, corrections, history, recalculation and visibility (rows 86–102, 108, 132). */
const app = buildApp();
let c;
let admin;
let oes;
const DATE = '2026-11-02'; // a Monday in the past

const setPunches = (session, body) =>
  send(session, 'put', '/api/v1/attendance/day/punches').send({
    entityId: Number(oes.id),
    employeeId: Number(c.report.employee.id),
    date: DATE,
    reason: 'Device was down',
    ...body,
  });
const day = (session, employee = c.report, date = DATE) =>
  session.agent.get(`/api/v1/attendance/day?entityId=${oes.id}&employeeId=${employee.employee.id}&date=${date}`);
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
  await send(admin, 'post', '/api/v1/shifts').send({
    entityId: Number(oes.id),
    code: 'DAY',
    name: 'Day',
    startTime: '09:00',
    endTime: '17:30',
    breakMinutes: 30,
    minMinutes: 420,
    weekdays: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ weekdayIso: d, isWeekOff: d === 7 })),
  });
  await send(admin, 'post', '/api/v1/attendance-policies').send({
    entityId: Number(oes.id),
    name: 'Standard',
    method: 'FIRST_LAST',
    graceInMinutes: 10,
    effectiveFrom: '2026-01-01',
  });
  for (const p of [c.report, c.manager, c.peerReport]) {
    await send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
  }
});

describe('manual entry and correction (rows 100–102)', () => {
  it('enters a day, then corrects it: old punches are voided and kept, history and audit written', async () => {
    const first = await setPunches(admin, {
      punches: [
        { time: '09:20', type: 'IN' },
        { time: '17:30', type: 'OUT' },
      ],
    });
    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({
      statusCode: 'PRESENT',
      lateApplicableMinutes: 20,
      hasManualOverride: true,
    });

    const second = await setPunches(admin, {
      punches: [
        { time: '09:00', type: 'IN' },
        { time: '17:30', type: 'OUT' },
      ],
      reason: 'Employee showed the gate register',
    });
    expect(second.body.data).toMatchObject({ lateMinutes: 0, rowVersion: 2 });

    expect(await AttendancePunch.count()).toBe(4);
    expect(await AttendancePunch.count({ where: { voidedAt: null } })).toBe(2);
    const detail = await day(admin);
    expect(detail.body.data.punches.filter((p) => p.voided)).toHaveLength(2);
    expect(detail.body.data.punches.find((p) => p.voided).voidReason).toBe('Employee showed the gate register');
    expect(detail.body.data.revisions.map((r) => r.action)).toEqual(['CORRECT', 'CREATE']);
    expect(detail.body.data.revisions[0].before.lateMinutes).toBe(20);
    expect(await AuditLog.count({ where: { action: 'ATTENDANCE_CORRECTED' } })).toBe(1);

    // The same punches again change nothing.
    const same = await setPunches(admin, {
      punches: [
        { time: '09:00', type: 'IN' },
        { time: '17:30', type: 'OUT' },
      ],
    });
    expect(same.body.error.code).toBe('NO_CHANGE');
  });

  it('needs a reason, refuses future dates and people outside the entity', async () => {
    expect((await setPunches(admin, { punches: [], reason: '' })).status).toBe(400);
    expect((await setPunches(admin, { punches: [], date: '2099-01-05' })).body.error.code).toBe('FUTURE_DATE');
    const outsider = await setPunches(admin, { employeeId: Number(c.indirect.employee.id), punches: [] });
    expect(outsider.body.error.code).toBe('NOT_IN_ENTITY');
  });

  it('a night shift punch after midnight belongs to the start date', async () => {
    const res = await setPunches(admin, {
      punches: [
        { time: '09:00', type: 'IN' },
        { time: '01:00', nextDay: true, type: 'OUT' },
      ],
    });
    expect(res.body.data.effectiveOutAt).toBe('2026-11-02T19:30:00.000Z');
    expect(res.body.data.needsReview).toBe(true); // far outside the day shift: flagged
  });

  it('Managers cannot correct attendance by default (row 108)', async () => {
    await hrmsOn(c.manager);
    const manager = await signIn(app, { user: c.manager.user });
    expect((await setPunches(manager, { punches: [] })).status).toBe(403);
  });
});

describe('recalculation (row 96)', () => {
  it('calculates everyone in the entity; absent days appear; manual days keep their mark; no duplicate history', async () => {
    await setPunches(admin, {
      punches: [
        { time: '09:00', type: 'IN' },
        { time: '17:30', type: 'OUT' },
      ],
    });
    const body = { entityId: Number(oes.id), from: DATE, to: DATE };
    const first = await send(admin, 'post', '/api/v1/attendance/recalculate').send(body);
    expect(first.body.data).toMatchObject({ calculated: 3, failed: 0 });
    const absent = await AttendanceDay.findOne({ where: { employeeId: c.peerReport.employee.id } });
    expect(absent.statusCode).toBe('ABSENT');
    const manual = await AttendanceDay.findOne({ where: { employeeId: c.report.employee.id } });
    expect(manual.hasManualOverride).toBe(true);

    const revisions = await AttendanceDayRevision.count();
    const again = await send(admin, 'post', '/api/v1/attendance/recalculate').send(body);
    expect(again.body.data).toMatchObject({ calculated: 3, changed: 0 });
    expect(await AttendanceDayRevision.count()).toBe(revisions);
  });

  it('refuses more than 31 days', async () => {
    const res = await send(admin, 'post', '/api/v1/attendance/recalculate').send({
      entityId: Number(oes.id),
      from: '2026-09-01',
      to: '2026-10-15',
    });
    expect(res.status).toBe(400);
  });
});

describe('visibility (rows 86, 87, 132)', () => {
  beforeEach(async () => {
    await setPunches(admin, {
      punches: [
        { time: '09:00', type: 'IN' },
        { time: '17:30', type: 'OUT' },
      ],
    });
  });

  it('an employee reads only their own days and month', async () => {
    await hrmsOn(c.report);
    const employee = await signIn(app, { user: c.report.user });
    expect((await day(employee)).status).toBe(200);
    expect((await day(employee, c.peerReport)).status).toBe(404);
    const month = await employee.agent.get(`/api/v1/attendance/month?entityId=${oes.id}&month=2026-11`);
    expect(month.body.data.rows.find((r) => r.date === DATE).day.statusCode).toBe('PRESENT');
    expect(month.body.data.totals.payableUnits).toBe(1);
    expect((await employee.agent.get(`/api/v1/attendance/register?entityId=${oes.id}&date=${DATE}`)).status).toBe(403);
  });

  it('a manager sees the register and month grid of their team only', async () => {
    await hrmsOn(c.manager);
    const manager = await signIn(app, { user: c.manager.user });
    const register = await manager.agent.get(`/api/v1/attendance/register?entityId=${oes.id}&date=${DATE}`);
    expect(register.body.data.rows.map((r) => r.employee.id).sort()).toEqual(
      [Number(c.manager.employee.id), Number(c.report.employee.id)].sort(),
    );
    const mine = register.body.data.rows.find((r) => r.employee.id === Number(c.report.employee.id));
    expect(mine).toMatchObject({ schedule: { dayType: 'WORKDAY' }, day: { statusCode: 'PRESENT' } });
    const grid = await manager.agent.get(`/api/v1/attendance/team-month?entityId=${oes.id}&month=2026-11`);
    expect(grid.body.data.rows).toHaveLength(2);
    // Stage 21D: the check-in time (local) and the late flag for the roster cells
    const cell = grid.body.data.rows
      .find((r) => r.employee.id === Number(c.report.employee.id))
      .days.find((d) => d.date === DATE);
    expect(cell).toMatchObject({ statusCode: 'PRESENT', inTime: '09:00', late: false });
    expect((await day(manager, c.peerReport)).status).toBe(404);
  });

  it('marks a day late in the month grid when the check-in is past the grace period (Stage 21D)', async () => {
    await setPunches(admin, {
      punches: [
        { time: '09:20', type: 'IN' },
        { time: '17:30', type: 'OUT' },
      ],
    });
    const grid = await admin.agent.get(`/api/v1/attendance/team-month?entityId=${oes.id}&month=2026-11`);
    const cell = grid.body.data.rows
      .find((r) => r.employee.id === Number(c.report.employee.id))
      .days.find((d) => d.date === DATE);
    expect(cell).toMatchObject({ inTime: '09:20', late: true });
  });
});
