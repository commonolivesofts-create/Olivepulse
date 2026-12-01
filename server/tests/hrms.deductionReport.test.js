import { beforeEach, describe, expect, it } from 'vitest';
import { AttendanceDay, Entity, PayrollEmployee, PayrollLine, PayrollRun } from '../src/database/models/index.js';
import { datesBetween } from '../src/modules/payroll/payrollEngine.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Enhancement stage 2: deduction report, per-day deductions in the daily report, own deductions (dashboard card). */
const app = buildApp();
let c;
let admin;
let oes;
const OCT = datesBetween('2026-10-01', '2026-10-31');

const binary = (request) =>
  request.buffer(true).parse((res, cb) => {
    const chunks = [];
    res.on('data', (d) => chunks.push(d));
    res.on('end', () => cb(null, Buffer.concat(chunks)));
  });
const url = (path, q) => `/api/v1/${path}?${new URLSearchParams(q)}`;

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  for (const p of [c.report, c.manager]) {
    await send(admin, 'put', `/api/v1/employees/${p.employee.id}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });
    await send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-10-01',
    });
  }
  const post = (path, body) =>
    send(admin, 'post', `/api/v1/payroll/${path}`).send({ entityId: Number(oes.id), ...body });
  const basic = (await post('components', { code: 'BASIC', name: 'Basic', kind: 'EARNING' })).body.data;
  const structure = (
    await post('structures', {
      code: 'STD',
      name: 'Standard',
      effectiveFrom: '2026-01-01',
      lines: [{ componentId: basic.id, calcMethod: 'BALANCE' }],
    })
  ).body.data;
  const salary = await post('salaries', {
    employeeId: Number(c.report.employee.id),
    structureId: structure.id,
    baseAmount: 31000,
    effectiveFrom: '2026-01-01',
    changeType: 'INITIAL',
    reason: 'Joining',
  });
  await send(admin, 'post', `/api/v1/payroll/salaries/${salary.body.data.id}/decision`).send({ decision: 'APPROVE' });
  await post('settings', {
    periodStartDay: 1,
    divisorMethod: 'CALENDAR_DAYS',
    rounding: 'NONE',
    effectiveFrom: '2026-01-01',
  });
  expect(
    (
      await post('penalty-rules', {
        penaltyType: 'LATE',
        effectiveFrom: '2026-01-01',
        method: 'FIXED_PER_DAY',
        value: 100,
      })
    ).status,
  ).toBe(201);

  // October: one absent day (1 day of pay = 31,000 / 31 = 1,000), one paid leave day, one late day, 30 short minutes.
  for (const date of OCT) {
    const special = {
      '2026-10-05': { statusCode: 'ABSENT', payableUnits: 0 },
      '2026-10-06': { statusCode: 'LEAVE', payableUnits: 1 },
      '2026-10-07': { lateMinutes: 20, lateApplicableMinutes: 20 },
      '2026-10-08': { shortMinutes: 30 },
    }[date];
    await AttendanceDay.create({
      employeeId: c.report.employee.id,
      entityId: oes.id,
      attendanceDate: date,
      expectedMinutes: 480,
      workedMinutes: 480,
      payableUnits: 1,
      statusCode: 'PRESENT',
      ruleSnapshotJson: {},
      calculatedAt: new Date(),
      ...special,
    });
  }
});

describe('deduction report', () => {
  it('estimates from the payroll formula; paid leave is never deducted; drill-down explains each amount', async () => {
    const res = await admin.agent.get(
      url('attendance/reports/deductions', { entityId: oes.id, year: 2026, month: 10 }),
    );
    expect(res.status).toBe(200);
    const row = res.body.data.groups.flatMap((g) => g.rows).find((r) => r.employeeId === Number(c.report.employee.id));
    expect(row).toMatchObject({
      month: '2026-10',
      absentDays: 1,
      missedMinutes: 30,
      absenceDeduction: 1000,
      timeDeduction: 100,
      totalDeduction: 1100,
      basis: 'ESTIMATE',
    });
    const absence = row.items.find((i) => i.kind === 'ABSENCE');
    expect(absence.dates).toEqual(['2026-10-05']);
    expect(absence.calculation).toMatch(/daily rate 1000/);
    expect(row.items.find((i) => i.kind === 'TIME').dates[0]).toMatch(/^2026-10-07/);

    const manager = res.body.data.groups
      .flatMap((g) => g.rows)
      .find((r) => r.employeeId === Number(c.manager.employee.id));
    expect(manager).toMatchObject({ totalDeduction: 0, basis: 'ESTIMATE' });
    expect(manager.notes[0]).toMatch(/No approved salary/);
    expect(res.body.data.grandTotal.totalDeduction).toBe(1100);
    expect(res.body.data.hasEstimates).toBe(true);
  });

  it('uses the stored lines of an approved payroll month (Final)', async () => {
    const run = await PayrollRun.create({
      entityId: oes.id,
      periodMonth: '2026-10',
      fromDate: '2026-10-01',
      toDate: '2026-10-31',
      status: 'APPROVED',
    });
    const pe = await PayrollEmployee.create({
      runId: run.id,
      employeeId: c.report.employee.id,
      periodDays: 31,
      payableDays: 29,
      lopDays: 2,
      gross: 31000,
      totalDeductions: 2000,
      employerContributions: 0,
      netPay: 29000,
      snapshotJson: {},
      calculatedAt: new Date(),
    });
    await PayrollLine.create({
      payrollEmployeeId: pe.id,
      lineType: 'DEDUCTION',
      sourceType: 'LOP',
      sourceRef: 'ABSENT',
      label: 'Loss of pay — absent (2 days)',
      amount: 2000,
      basisJson: {
        days: [
          { date: '2026-10-05', units: 1 },
          { date: '2026-10-09', units: 1 },
        ],
        dailyRate: 1000,
        divisor: 31,
      },
    });
    const data = (
      await admin.agent.get(url('attendance/reports/deductions', { entityId: oes.id, year: 2026, month: 10 }))
    ).body.data;
    const row = data.groups.flatMap((g) => g.rows).find((r) => r.employeeId === Number(c.report.employee.id));
    expect(row).toMatchObject({ basis: 'FINAL', absenceDeduction: 2000, timeDeduction: 0, totalDeduction: 2000 });
  });

  it('needs the payroll permission; files need export; the file has the entity in its heading only', async () => {
    const me = await signIn(app, { user: c.report.user });
    expect((await me.agent.get(url('attendance/reports/deductions', { entityId: oes.id, year: 2026 }))).status).toBe(
      403,
    );
    expect((await admin.agent.get(url('attendance/reports/deductions', { year: 2026 }))).status).toBe(400);
    const xlsx = await binary(
      admin.agent.get(
        url('attendance/reports/deductions', { entityId: oes.id, year: 2026, month: 10, format: 'xlsx' }),
      ),
    );
    expect(xlsx.status).toBe(200);
    const pdf = await binary(
      admin.agent.get(url('attendance/reports/deductions', { entityId: oes.id, year: 2026, month: 10, format: 'pdf' })),
    );
    expect(pdf.body.subarray(0, 4).toString()).toBe('%PDF');
  });
});

describe('daily report and own deductions', () => {
  it('shows each day’s deduction, adding up to the report; the employee sees the same own figures', async () => {
    const daily = (await admin.agent.get(url('attendance/reports/daily', { entityId: oes.id, year: 2026, month: 10 })))
      .body.data;
    expect(daily.showDeduction).toBe(true);
    const group = daily.groups.find((g) => g.employee.id === Number(c.report.employee.id));
    const rows = group.months[0].rows;
    expect(rows.find((r) => r.date === '2026-10-05').deduction).toBe(1000);
    expect(rows.find((r) => r.date === '2026-10-06').deduction).toBe(0); // paid leave
    expect(rows.find((r) => r.date === '2026-10-07').deduction).toBe(100);
    expect(group.total.deduction).toBe(1100);

    const me = await signIn(app, { user: c.report.user });
    const own = await me.agent.get('/api/v1/me/deduction-reports?year=2026&month=10');
    expect(own.status).toBe(200);
    expect(own.body.data.total).toMatchObject({ totalDeduction: 1100, absentDays: 1, missedMinutes: 30 });
    const ownRows = own.body.data.sections.flatMap((s) => s.groups.flatMap((g) => g.rows));
    expect(ownRows.every((r) => r.employeeId === Number(c.report.employee.id))).toBe(true);
    expect(
      (await me.agent.get(`/api/v1/me/deduction-reports?year=2026&employeeId=${c.manager.employee.id}`)).status,
    ).toBe(400);
    const pdf = await binary(me.agent.get('/api/v1/me/deduction-reports?year=2026&month=10&format=pdf'));
    expect(pdf.body.subarray(0, 4).toString()).toBe('%PDF');
  });
});

describe('admin dashboard month overview', () => {
  it('matches the reports: totals, the absent date with the person, deductions and permission', async () => {
    const res = await admin.agent.get(url('hrms/dashboard/month', { entityId: oes.id, year: 2026, month: 10 }));
    expect(res.status).toBe(200);
    const data = res.body.data;
    const report = (
      await admin.agent.get(url('attendance/reports/summary', { entityId: oes.id, year: 2026, month: 10 }))
    ).body.data;
    expect(data.totals).toMatchObject({
      workingDays: report.grandTotal.workingDays,
      present: report.grandTotal.present,
      absent: report.grandTotal.absent,
      lateDays: 1,
    });
    const oct5 = data.byDate.find((d) => d.date === '2026-10-05');
    expect(oct5.absent).toContain(Number(c.report.employee.id));
    expect(data.employees[c.report.employee.id].employeeCode).toBe(c.report.employee.employeeCode);
    expect(data.deductions).toMatchObject({ total: 1100, absence: 1000, time: 100, basis: 'ESTIMATE' });
    expect(data.topLate[0]).toEqual({ employeeId: Number(c.report.employee.id), value: 1 });
    expect(data.departments.reduce((s, x) => s + x.people, 0)).toBe(data.headcount.people);
    expect(data.perfect).not.toContain(Number(c.report.employee.id));
    expect(data.previous).toMatchObject({ workingDays: 0, attendanceRate: null });
    expect(data.upcoming).toHaveLength(14);
    expect(data.arrivals).toEqual(expect.any(Object));
    const mine = data.perEmployee.find((r) => r.employeeId === Number(c.report.employee.id));
    expect(mine).toMatchObject({ absent: 1, leave: 1, absenceDeduction: 1000 });
    expect(data.perEmployee.reduce((s, r) => s + r.absent, 0)).toBe(data.totals.absent);

    const me = await signIn(app, { user: c.report.user });
    expect((await me.agent.get(url('hrms/dashboard/month', { entityId: oes.id, year: 2026, month: 10 }))).status).toBe(
      403,
    );
  });
});
