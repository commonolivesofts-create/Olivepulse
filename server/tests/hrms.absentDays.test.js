import { beforeEach, describe, expect, it } from 'vitest';
import { AttendanceDay, AttendancePunch, Entity } from '../src/database/models/index.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Absent days report: a working day with no punch is absent; Excel export. */
const app = buildApp();
let c;
let admin;
let oes;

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
      effectiveFrom: '2026-10-11',
    });
  }
});

describe('absent days report', () => {
  it('counts working days without a punch from the start of membership; exports Excel', async () => {
    const e = c.report.employee;
    await AttendancePunch.create({
      employeeId: e.id,
      entityId: oes.id,
      attendanceDate: '2026-10-12',
      punchAt: new Date('2026-10-12T04:00:00Z'),
      punchType: 'IN',
      source: 'MANUAL',
    });
    // A voided punch does not count.
    await AttendancePunch.create({
      employeeId: e.id,
      entityId: oes.id,
      attendanceDate: '2026-10-14',
      punchAt: new Date('2026-10-14T04:00:00Z'),
      punchType: 'IN',
      source: 'MANUAL',
      voidedAt: new Date(),
    });
    // A day set to present by hand counts as attended.
    await AttendanceDay.create({
      employeeId: e.id,
      entityId: oes.id,
      attendanceDate: '2026-10-13',
      statusCode: 'PRESENT',
      ruleSnapshotJson: {},
      calculatedAt: new Date(),
    });

    const res = await admin.agent.get(`/api/v1/attendance/reports/absent-days?entityId=${oes.id}&month=2026-10`);
    expect(res.status).toBe(200);
    const row = res.body.data.rows.find((r) => r.employeeId === Number(e.id));
    // 11–31 Oct = 21 days; no shift set up, so all are working days and flagged.
    expect(row).toMatchObject({ workingDays: 21, absentDays: 19 });
    expect(row.absentDates.startsWith('2026-10-11, 2026-10-14')).toBe(true);
    expect(res.body.data.daysWithoutShift).toBe(42);

    const xlsx = await admin.agent
      .get(`/api/v1/attendance/reports/absent-days?entityId=${oes.id}&month=2026-10&format=xlsx`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks = [];
        r.on('data', (d) => chunks.push(d));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(xlsx.status).toBe(200);
    expect(xlsx.body.subarray(0, 2).toString()).toBe('PK');
  });

  it('rejects a bad month', async () => {
    const res = await admin.agent.get(`/api/v1/attendance/reports/absent-days?entityId=${oes.id}&month=2026-13`);
    expect(res.status).toBe(400);
  });
});
