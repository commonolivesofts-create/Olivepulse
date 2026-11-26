import { beforeEach, describe, expect, it } from 'vitest';
import {
  AttendanceDay,
  Entity,
  PayrollEmployee,
  PayrollLine,
  PayrollRun,
  SalaryComponent,
  StatutoryRule,
} from '../src/database/models/index.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 14B — monthly attendance summary, off-day work, deduction and statutory reports, PDF (rows 173–182). */
const app = buildApp();
let c;
let admin;
let oes;

const binary = (request) =>
  request.buffer(true).parse((res, cb) => {
    const chunks = [];
    res.on('data', (d) => chunks.push(d));
    res.on('end', () => cb(null, Buffer.concat(chunks)));
  });

const day = (employee, date, statusCode, extra = {}) =>
  AttendanceDay.create({
    employeeId: employee.id,
    entityId: oes.id,
    attendanceDate: date,
    statusCode,
    ruleSnapshotJson: {},
    calculatedAt: new Date(),
    ...extra,
  });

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
});

describe('attendance summaries (rows 173, 175)', () => {
  it('adds up a month per person; lists work on weekly offs and holidays; PDF and Excel', async () => {
    const e = c.report.employee;
    await day(e, '2026-10-01', 'PRESENT', { workedMinutes: 480, lateApplicableMinutes: 15, payableUnits: 1 });
    await day(e, '2026-10-02', 'HALF_DAY', { workedMinutes: 240, payableUnits: 0.5 });
    await day(e, '2026-10-03', 'ABSENT');
    await day(e, '2026-10-04', 'WEEK_OFF', { workedMinutes: 180, payableUnits: 1 });
    await day(e, '2026-10-05', 'MISSING_PUNCH');

    const summary = (await admin.agent.get(`/api/v1/attendance/reports/monthly?entityId=${oes.id}&month=2026-10`)).body
      .data;
    const row = summary.rows.find((r) => r.employeeId === Number(e.id));
    expect(row).toMatchObject({
      present: 1,
      halfDay: 1,
      absent: 1,
      weekOff: 1,
      unresolved: 1,
      lateMinutes: 15,
      workedHours: '15:00',
      payableDays: 2.5,
    });

    const off = (
      await admin.agent.get(`/api/v1/attendance/reports/off-day-work?entityId=${oes.id}&from=2026-10-01&to=2026-10-31`)
    ).body.data;
    expect(off.rows).toEqual([
      expect.objectContaining({ date: '2026-10-04', dayType: 'Week off', workedHours: '3:00' }),
    ]);

    const pdf = await binary(
      admin.agent.get(`/api/v1/attendance/reports/monthly?entityId=${oes.id}&month=2026-10&format=pdf`),
    );
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.body.subarray(0, 4).toString()).toBe('%PDF');
    const xlsx = await binary(
      admin.agent.get(`/api/v1/attendance/reports/monthly?entityId=${oes.id}&month=2026-10&format=xlsx`),
    );
    expect(xlsx.body.subarray(0, 2).toString()).toBe('PK');
  });
});

describe('payroll reports (rows 178, 179)', () => {
  it('reports deductions by type and statutory shares from approved payroll only', async () => {
    const pfComponent = await SalaryComponent.create({
      entityId: oes.id,
      code: 'PF',
      name: 'Provident fund',
      kind: 'DEDUCTION',
      nature: 'FIXED',
      isTaxable: false,
      affectedByLop: false,
      displayOrder: 1,
      status: 'ACTIVE',
    });
    const rule = await StatutoryRule.create({
      deductionComponentId: pfComponent.id,
      entityId: oes.id,
      ruleType: 'PF',
      name: 'Provident fund',
      employeeRate: 12,
      employerRate: 12,
      effectiveFrom: '2026-01-01',
      status: 'ACTIVE',
    });
    const run = async (periodMonth, status) =>
      PayrollRun.create({
        entityId: oes.id,
        periodMonth,
        fromDate: `${periodMonth}-01`,
        toDate: `${periodMonth}-28`,
        status,
      });
    const person = (runId) =>
      PayrollEmployee.create({
        runId,
        employeeId: c.report.employee.id,
        periodDays: 30,
        payableDays: 29,
        lopDays: 1,
        gross: 30000,
        totalDeductions: 3000,
        employerContributions: 1800,
        netPay: 27000,
        snapshotJson: {},
        calculatedAt: new Date(),
      });
    const line = (pe, lineType, sourceType, sourceRef, amount, basisJson = null) =>
      PayrollLine.create({
        payrollEmployeeId: pe.id,
        lineType,
        sourceType,
        sourceRef,
        label: sourceType,
        amount,
        basisJson,
      });

    const approved = await person((await run('2026-09', 'LOCKED')).id);
    await line(approved, 'DEDUCTION', 'LOP', 'ABSENT', 1000);
    await line(approved, 'DEDUCTION', 'STATUTORY', `PF:${rule.id}:EE`, 1800, { base: 15000 });
    await line(approved, 'EMPLOYER', 'STATUTORY', `PF:${rule.id}:ER`, 1800, { base: 15000 });
    const draft = await person((await run('2026-10', 'DRAFT')).id);
    await line(draft, 'DEDUCTION', 'LOP', 'ABSENT', 999);

    const ded = (await admin.agent.get(`/api/v1/payroll/reports/deductions?entityId=${oes.id}&from=2026-09&to=2026-10`))
      .body.data;
    expect(ded.months).toEqual(['2026-09']); // the draft month is not reported
    expect(ded.rows[0]).toMatchObject({ LOP: 1000, STATUTORY: 1800, total: 2800 });

    const stat = (await admin.agent.get(`/api/v1/payroll/reports/statutory?entityId=${oes.id}&from=2026-09&to=2026-09`))
      .body.data;
    expect(stat.rows[0]).toMatchObject({
      rule: 'Provident fund',
      base: 15000,
      employee: 1800,
      employer: 1800,
      total: 3600,
    });
    expect(stat.summary[0]).toMatchObject({ people: 1, total: 3600 });

    const pdf = await binary(
      admin.agent.get(`/api/v1/payroll/reports/statutory?entityId=${oes.id}&from=2026-09&to=2026-09&format=pdf`),
    );
    expect(pdf.body.subarray(0, 4).toString()).toBe('%PDF');

    // Managers without payroll access see nothing.
    const manager = await signIn(app, { user: c.manager.user });
    expect(
      (await manager.agent.get(`/api/v1/payroll/reports/deductions?entityId=${oes.id}&from=2026-09&to=2026-09`)).status,
    ).toBe(403);
  });
});
