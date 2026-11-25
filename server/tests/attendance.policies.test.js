import { beforeEach, describe, expect, it } from 'vitest';
import { AttendanceDay, AuditLog, Entity, sequelize } from '../src/database/models/index.js';
import { recalculateDay } from '../src/modules/hrms/attendance.service.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 7C — policies, overrides, preview and the stored calculation (rows 49–58, 86, 94, 96). */
const app = buildApp();
let c;
let admin;
let oes;
let shift;

const POLICY = {
  name: 'Standard',
  method: 'FIRST_LAST',
  graceInMinutes: 10,
  graceOutMinutes: 5,
  effectiveFrom: '2026-01-01',
};
const create = (body) =>
  send(admin, 'post', '/api/v1/attendance-policies').send({ entityId: Number(oes.id), ...POLICY, ...body });
const IST = (date, time) => {
  const [h, m] = time.split(':').map(Number);
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCMinutes(h * 60 + m - 330);
  return d.toISOString();
};

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  shift = (
    await send(admin, 'post', '/api/v1/shifts').send({
      entityId: Number(oes.id),
      code: 'DAY',
      name: 'Day',
      startTime: '09:00',
      endTime: '17:30',
      breakMinutes: 30,
      minMinutes: 420,
      weekdays: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ weekdayIso: d, isWeekOff: d === 7 })),
    })
  ).body.data;
  await send(admin, 'post', `/api/v1/employees/${c.report.employee.id}/entity-assignments`).send({
    entityId: Number(oes.id),
    isPrimary: true,
    effectiveFrom: '2026-01-01',
  });
});

describe('statuses and policies (rows 49–51)', () => {
  it('lists the seeded statuses', async () => {
    const res = await admin.agent.get('/api/v1/attendance-statuses');
    expect(res.body.data.map((s) => s.code)).toEqual([
      'PRESENT',
      'HALF_DAY',
      'ABSENT',
      'LEAVE',
      'HOLIDAY',
      'WEEK_OFF',
      'MISSING_PUNCH',
      'PENDING',
    ]);
  });

  it('creates a policy, refuses overlaps and wrong combinations, audits', async () => {
    expect((await create()).status).toBe(201);
    expect(await AuditLog.count({ where: { action: 'ATTENDANCE_POLICY_CREATED' } })).toBe(1);

    const overlap = await create({ name: 'Second', effectiveFrom: '2026-06-01' });
    expect(overlap.body.error.code).toBe('POLICY_OVERLAP');

    const bad = await create({ name: 'Bad', breakMethod: 'ACTUAL', effectiveFrom: '2030-01-01' });
    expect(bad.body.error.details[0].field).toBe('breakMethod');
    const order = await create({ name: 'Bad', fullDayMinutes: 200, halfDayMinutes: 300, effectiveFrom: '2030-01-01' });
    expect(order.body.error.details[0].field).toBe('halfDayMinutes');
  });

  it('an employee override may overlap the entity policy, but the person must be in the entity', async () => {
    await create();
    const ok = await create({ name: 'Flexible', employeeId: Number(c.report.employee.id), graceInMinutes: 30 });
    expect(ok.status).toBe(201);
    expect(ok.body.data.employee.id).toBe(Number(c.report.employee.id));
    const outsider = await create({ name: 'X', employeeId: Number(c.peerReport.employee.id) });
    expect(outsider.body.error.details[0].field).toBe('employeeId');
  });

  it('is Admin-only by default', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    expect((await manager.agent.get(`/api/v1/attendance-policies?entityId=${oes.id}`)).status).toBe(403);
  });
});

describe('policy preview (row 58)', () => {
  it('runs the real calculation on sample punches; nothing is saved', async () => {
    const res = await send(admin, 'post', '/api/v1/attendance-policies/simulate').send({
      entityId: Number(oes.id),
      shiftId: shift.id,
      date: '2026-12-07',
      policy: { method: 'FIRST_LAST', graceInMinutes: 10 },
      punches: [
        { time: '09:20', type: 'IN' },
        { time: '17:30', type: 'OUT' },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.thresholds).toEqual({ full: 420, half: 210 });
    expect(res.body.data.result).toMatchObject({
      statusCode: 'PRESENT',
      workedMinutes: 460,
      lateMinutes: 20,
      lateApplicableMinutes: 20,
    });
    expect(await AttendanceDay.count()).toBe(0);
  });
});

describe('stored calculation (rows 86, 94, 96)', () => {
  const recalc = (punches, date = '2026-11-02') =>
    sequelize.transaction((transaction) =>
      recalculateDay({
        entityId: Number(oes.id),
        employeeId: Number(c.report.employee.id),
        date,
        punches,
        transaction,
      }),
    );

  it('uses the employee override, keeps a rule snapshot, and replaces (not adds) on recalculation', async () => {
    await create();
    await create({ name: 'Flexible', employeeId: Number(c.report.employee.id), graceInMinutes: 30 });

    const first = await recalc([
      { at: IST('2026-11-02', '09:20'), type: 'IN' },
      { at: IST('2026-11-02', '17:30'), type: 'OUT' },
    ]);
    expect(first.before).toBeNull();
    expect(first.after).toMatchObject({
      statusCode: 'PRESENT',
      lateMinutes: 20,
      lateApplicableMinutes: 0, // 30 minutes grace from the override
      payableUnits: 1,
      rowVersion: 1,
    });
    expect(first.after.ruleSnapshot.policy).toMatchObject({ name: 'Flexible', graceInMinutes: 30 });

    const second = await recalc([{ at: IST('2026-11-02', '09:20'), type: 'IN' }]);
    expect(second.before.statusCode).toBe('PRESENT');
    expect(second.after).toMatchObject({ statusCode: 'MISSING_PUNCH', workedMinutes: 0, rowVersion: 2 });
    expect(await AttendanceDay.count()).toBe(1);
  });

  it('without any policy the day waits for review; future dates are refused', async () => {
    const res = await recalc([]);
    expect(res.after).toMatchObject({ statusCode: 'PENDING', needsReview: true });
    expect(res.after.reviewReason).toMatch(/No attendance policy/);
    await expect(recalc([], '2099-01-01')).rejects.toMatchObject({ code: 'FUTURE_DATE' });
  });
});
