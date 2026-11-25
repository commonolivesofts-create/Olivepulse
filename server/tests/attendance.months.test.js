import { beforeEach, describe, expect, it } from 'vitest';
import { AttendanceDay, AuditLog, Entity, SystemSetting } from '../src/database/models/index.js';
import { runNightlyAttendance, NIGHTLY_SETTING } from '../src/modules/hrms/attendanceMonths.service.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 7F — month approval and lock (row 98), nightly run (row 99), reports (rows 173, 174, 181). */
const app = buildApp();
let c;
let admin;
let oes;
const MONTH = '2026-10';

const setPunches = (date, punches, employee = c.report) =>
  send(admin, 'put', '/api/v1/attendance/day/punches').send({
    entityId: Number(oes.id),
    employeeId: Number(employee.employee.id),
    date,
    punches,
    reason: 'From the gate register',
  });
const FULL = [
  { time: '09:00', type: 'IN' },
  { time: '17:30', type: 'OUT' },
];
const month = (action, body = {}) =>
  send(admin, 'post', `/api/v1/attendance/months/${action}`).send({ entityId: Number(oes.id), month: MONTH, ...body });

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
    weekdays: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ weekdayIso: d, isWeekOff: d >= 6 })),
  });
  await send(admin, 'post', '/api/v1/attendance-policies').send({
    entityId: Number(oes.id),
    name: 'Standard',
    method: 'FIRST_LAST',
    graceInMinutes: 10,
    effectiveFrom: '2026-01-01',
  });
  // Only the report is in OES, from 26 Oct: a short month to resolve.
  await send(admin, 'post', `/api/v1/employees/${c.report.employee.id}/entity-assignments`).send({
    entityId: Number(oes.id),
    isPrimary: true,
    effectiveFrom: '2026-10-26',
  });
});

describe('month approval and lock (row 98)', () => {
  it('refuses while days are unresolved, then approve → lock → reopen with a reason', async () => {
    const blocked = await month('approve');
    expect(blocked.body.error.code).toBe('UNRESOLVED_DAYS'); // 26–30 Oct not calculated

    await send(admin, 'post', '/api/v1/attendance/recalculate').send({
      entityId: Number(oes.id),
      from: '2026-10-26',
      to: '2026-10-31',
    });
    const status = await admin.agent.get(`/api/v1/attendance/months/status?entityId=${oes.id}&month=${MONTH}`);
    expect(status.body.data.summary).toMatchObject({ unresolved: 0, people: 1, byStatus: { ABSENT: 5, WEEK_OFF: 1 } });

    expect((await month('lock')).body.error.code).toBe('WRONG_STATE'); // approve first
    expect((await month('approve')).body.data.status).toBe('APPROVED');
    expect((await month('lock')).body.data.status).toBe('LOCKED');

    // Locked: corrections and recalculation are refused or skipped.
    expect((await setPunches('2026-10-27', FULL)).body.error.code).toBe('MONTH_LOCKED');
    const recalc = await send(admin, 'post', '/api/v1/attendance/recalculate').send({
      entityId: Number(oes.id),
      from: '2026-10-26',
      to: '2026-10-31',
    });
    expect(recalc.body.data).toMatchObject({ calculated: 0, skipped: 6 });

    expect((await month('reopen')).status).toBe(400); // reason required
    const reopened = await month('reopen', { reason: 'Late gate register from security' });
    expect(reopened.body.data).toMatchObject({ status: 'OPEN', reopenReason: 'Late gate register from security' });
    expect((await setPunches('2026-10-27', FULL)).body.data.statusCode).toBe('PRESENT');
    expect(await AuditLog.count({ where: { action: 'ATTENDANCE_MONTH_REOPENED' } })).toBe(1);
  });

  it('a month cannot be approved before it ends; Managers cannot approve', async () => {
    const res = await send(admin, 'post', '/api/v1/attendance/months/approve').send({
      entityId: Number(oes.id),
      month: '2099-01',
    });
    expect(res.body.error.code).toBe('MONTH_NOT_FINISHED');
    const manager = await signIn(app, { user: c.manager.user });
    expect(
      (await send(manager, 'post', '/api/v1/attendance/months/approve').send({ entityId: 1, month: MONTH })).status,
    ).toBe(403);
  });
});

describe('nightly calculation (row 99)', () => {
  it('does nothing while switched off; when on, calculates the last two finished days', async () => {
    expect(await runNightlyAttendance({ now: new Date('2026-10-29T06:00:00Z') })).toEqual({ enabled: false });
    const on = await send(admin, 'put', '/api/v1/attendance/processing/settings').send({ nightlyEnabled: true });
    expect(on.body.data.nightlyEnabled).toBe(true);
    expect((await SystemSetting.findByPk(NIGHTLY_SETTING)).valueJson).toBe(true);

    const result = await runNightlyAttendance({ now: new Date('2026-10-29T06:00:00Z') });
    const oesRun = result.entities.find((e) => e.code === 'OES');
    expect(oesRun).toMatchObject({ from: '2026-10-27', to: '2026-10-28', calculated: 2, failed: 0 });
    expect(await AttendanceDay.count({ where: { employeeId: c.report.employee.id } })).toBe(2);
  });
});

describe('reports (rows 173, 174, 181)', () => {
  beforeEach(async () => {
    await setPunches('2026-10-26', [
      { time: '09:25', type: 'IN' },
      { time: '17:30', type: 'OUT' },
    ]);
    await setPunches('2026-10-27', [{ time: '09:00', type: 'IN' }]);
  });
  const report = (path) => admin.agent.get(`/api/v1/attendance/reports/${path}`);

  it('lists days and exceptions from the stored results', async () => {
    const days = await report(`days?entityId=${oes.id}&from=2026-10-26&to=2026-10-31`);
    expect(days.body.data.rows.map((r) => [r.date, r.status, r.in])).toEqual([
      ['2026-10-26', 'PRESENT', '09:25'],
      ['2026-10-27', 'MISSING_PUNCH', '09:00'],
    ]);
    const late = await report(`days?entityId=${oes.id}&from=2026-10-26&to=2026-10-31&type=late`);
    expect(late.body.data.rows).toHaveLength(1);
    const missing = await report(`days?entityId=${oes.id}&from=2026-10-26&to=2026-10-31&type=missing`);
    expect(missing.body.data.rows[0].date).toBe('2026-10-27');
  });

  it('lists corrections with who and why; downloads Excel; limits the period', async () => {
    const res = await report(`corrections?entityId=${oes.id}&from=2026-10-01&to=2026-10-31`);
    expect(res.body.data.rows).toHaveLength(2);
    expect(res.body.data.rows[0]).toMatchObject({ reason: 'From the gate register', action: 'CREATE' });

    const xlsx = await report(`days?entityId=${oes.id}&from=2026-10-26&to=2026-10-31&format=xlsx`);
    expect(xlsx.headers['content-type']).toMatch(/spreadsheetml/);
    expect((await report(`days?entityId=${oes.id}&from=2026-01-01&to=2026-10-31`)).status).toBe(400);
  });

  it('a manager sees only their team in the reports', async () => {
    await send(admin, 'put', `/api/v1/employees/${c.peerManager.employee.id}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });
    await send(admin, 'post', `/api/v1/employees/${c.peerManager.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
    const peer = await signIn(app, { user: c.peerManager.user });
    const res = await peer.agent.get(
      `/api/v1/attendance/reports/days?entityId=${oes.id}&from=2026-10-26&to=2026-10-31`,
    );
    expect(res.status).toBe(200);
    expect(res.body.data.rows).toHaveLength(0);
  });
});
