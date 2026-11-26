import { beforeEach, describe, expect, it } from 'vitest';
import { AttendanceDay, AuditLog, Entity, PayrollLine } from '../src/database/models/index.js';
import { calculatePayroll, datesBetween } from '../src/modules/payroll/payrollEngine.js';
import { periodFor } from '../src/modules/payroll/payrollRuns.service.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 10C — payroll month, readiness, calculation from attendance, draft refresh (rows 150–154, 161). */

const LINES = [
  {
    code: 'BASIC',
    componentId: 1,
    name: 'Basic',
    kind: 'EARNING',
    affectedByLop: true,
    calcMethod: 'PERCENT',
    percent: 40,
  },
  {
    code: 'HRA',
    componentId: 2,
    name: 'HRA',
    kind: 'EARNING',
    affectedByLop: true,
    calcMethod: 'PERCENT',
    percent: 50,
    percentOfCode: 'BASIC',
  },
  { code: 'SPECIAL', componentId: 3, name: 'Special', kind: 'EARNING', affectedByLop: true, calcMethod: 'BALANCE' },
];
const NOV = datesBetween('2026-11-01', '2026-11-30');
const present = (date, extra = {}) => ({
  date,
  payableUnits: 1,
  statusCode: 'PRESENT',
  expectedMinutes: 480,
  lateMinutes: 0,
  earlyMinutes: 0,
  shortMinutes: 0,
  needsReview: false,
  ...extra,
});
const baseInput = (overrides = {}) => ({
  period: { fromDate: '2026-11-01', toDate: '2026-11-30', monthNumber: 11 },
  setting: { divisorMethod: 'CALENDAR_DAYS', fixedDivisor: null, rounding: 'NONE' },
  segments: [{ assignmentId: 1, fromDate: '2026-11-01', toDate: '2026-11-30', baseAmount: 30000, lines: LINES }],
  employedDates: NOV,
  days: NOV.map((d) => present(d)),
  unpaidLeave: new Map(),
  penaltyRule: () => null,
  statutory: [],
  profile: { pfApplicable: true, esicApplicable: false, ptApplicable: true },
  components: new Map([
    [1, { code: 'BASIC', name: 'Basic' }],
    [10, { code: 'PF_EE', name: 'PF (employee)' }],
    [11, { code: 'PF_ER', name: 'PF (employer)' }],
    [12, { code: 'PT', name: 'Professional tax' }],
  ]),
  ...overrides,
});
const line = (result, ref) => result.lines.find((l) => l.sourceRef === ref);

describe('payroll engine (rows 152–154)', () => {
  it('full salary minus loss of pay; statutory on earned amounts; penalties from stored minutes', () => {
    const days = NOV.map((d) => present(d));
    days[2] = present(NOV[2], { payableUnits: 0, statusCode: 'ABSENT' });
    days[3] = present(NOV[3], { payableUnits: 0, statusCode: 'ABSENT' });
    days[4] = present(NOV[4], { payableUnits: 0, statusCode: 'LEAVE' });
    for (const i of [9, 10, 11, 12]) days[i] = present(NOV[i], { lateMinutes: 20 });
    const result = calculatePayroll(
      baseInput({
        days,
        unpaidLeave: new Map([[NOV[4], 1]]),
        penaltyRule: (type) => (type === 'LATE' ? { method: 'HALF_DAY_AFTER_N', afterN: 3, freeOccurrences: 0 } : null),
        statutory: [
          {
            id: 1,
            ruleType: 'PF',
            name: 'PF',
            employeeRate: 12,
            employerRate: 12,
            baseComponentIds: [1],
            baseCeiling: 15000,
            deductionComponentId: 10,
            employerComponentId: 11,
            slabs: [],
          },
          {
            id: 2,
            ruleType: 'PT',
            name: 'PT',
            deductionComponentId: 12,
            slabs: [
              { fromAmount: 0, toAmount: 9999.99, amount: 0, month: null },
              { fromAmount: 10000, toAmount: null, amount: 200, month: null },
            ],
          },
        ],
      }),
    );
    expect(line(result, 'BASIC').amount).toBe(12000);
    expect(line(result, 'ABSENT')).toMatchObject({ amount: 2000, label: 'Loss of pay — absent (2 days)' });
    expect(line(result, 'UNPAID_LEAVE').amount).toBe(1000);
    expect(line(result, 'PF:1:EE').amount).toBe(1296); // 12% of the earned basic 10,800
    expect(line(result, 'PF:1:ER')).toMatchObject({ lineType: 'EMPLOYER', amount: 1296 });
    expect(line(result, 'PT:2:EE').amount).toBe(200);
    expect(line(result, 'LATE')).toMatchObject({ amount: 500, label: 'Late arrival (4 times)' }); // ½ day after 3
    expect(result.totals).toEqual({ gross: 30000, deductions: 4996, employer: 1296, net: 25004, rounding: 0 });
    expect(result).toMatchObject({ periodDays: 30, payableDays: 27, lopDays: 3 });
  });

  it('a revision in the middle of the month is weighted by days; joining mid-month is loss of pay', () => {
    const revised = calculatePayroll(
      baseInput({
        segments: [
          { assignmentId: 1, fromDate: '2026-11-01', toDate: '2026-11-15', baseAmount: 30000, lines: LINES },
          { assignmentId: 2, fromDate: '2026-11-16', toDate: '2026-11-30', baseAmount: 36000, lines: LINES },
        ],
      }),
    );
    expect(revised.totals.gross).toBe(33000);
    const joined = calculatePayroll(
      baseInput({ employedDates: NOV.slice(10), days: NOV.slice(10).map((d) => present(d)) }),
    );
    expect(line(joined, 'NOT_EMPLOYED').amount).toBe(10000);
    expect(joined.totals.net).toBe(20000);
  });

  it('missing attendance and no salary are blocking exceptions; nothing is deducted for missing days', () => {
    const result = calculatePayroll(baseInput({ days: NOV.slice(0, 28).map((d) => present(d)) }));
    expect(result.exceptions[0]).toMatchObject({ code: 'MISSING_ATTENDANCE', blocking: true });
    expect(result.totals.net).toBe(30000);
    expect(calculatePayroll(baseInput({ segments: [] })).exceptions[0].code).toBe('NO_SALARY');
  });

  it('periods: calendar month, or from a start day in the month before', () => {
    expect(periodFor('2026-02', 1)).toEqual({ fromDate: '2026-02-01', toDate: '2026-02-28' });
    expect(periodFor('2026-01', 26)).toEqual({ fromDate: '2025-12-26', toDate: '2026-01-25' });
  });
});

const app = buildApp();
let c;
let admin;
let oes;

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  for (const p of [c.report, c.manager]) {
    await send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
  }
  const post = (path, body) =>
    send(admin, 'post', `/api/v1/payroll/${path}`).send({ entityId: Number(oes.id), ...body });
  const comp = {};
  for (const [code, kind] of [
    ['BASIC', 'EARNING'],
    ['SPECIAL', 'EARNING'],
    ['PF_EE', 'DEDUCTION'],
  ]) {
    comp[code] = (await post('components', { code, name: code, kind })).body.data;
  }
  const structure = (
    await post('structures', {
      code: 'STD',
      name: 'Standard',
      effectiveFrom: '2026-01-01',
      lines: [
        { componentId: comp.BASIC.id, calcMethod: 'PERCENT', percent: 50 },
        { componentId: comp.SPECIAL.id, calcMethod: 'BALANCE' },
      ],
    })
  ).body.data;
  const salary = await post('salaries', {
    employeeId: Number(c.report.employee.id),
    structureId: structure.id,
    baseAmount: 30000,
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
  await post('statutory-rules', {
    ruleType: 'PF',
    name: 'PF',
    employeeRate: 12,
    baseComponentIds: [comp.BASIC.id],
    deductionComponentId: comp.PF_EE.id,
    effectiveFrom: '2026-01-01',
  });
  await send(admin, 'put', `/api/v1/payroll/profiles/${c.report.employee.id}`).send({
    entityId: Number(oes.id),
    pfApplicable: true,
    esicApplicable: false,
    ptApplicable: false,
  });
  for (const date of NOV) {
    await AttendanceDay.create({
      employeeId: c.report.employee.id,
      entityId: oes.id,
      attendanceDate: date,
      expectedMinutes: 480,
      payableUnits: date === '2026-11-10' ? 0 : 1,
      statusCode: date === '2026-11-10' ? 'ABSENT' : 'PRESENT',
      ruleSnapshotJson: {},
      calculatedAt: new Date(),
    });
  }
});

describe('payroll month, readiness and calculation (rows 150, 151, 161)', () => {
  it('creates one month per entity, checks readiness, calculates, and a recalculation replaces the draft', async () => {
    const created = await send(admin, 'post', '/api/v1/payroll/runs').send({
      entityId: Number(oes.id),
      periodMonth: '2026-11',
    });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ fromDate: '2026-11-01', toDate: '2026-11-30', status: 'DRAFT' });
    expect(
      (await send(admin, 'post', '/api/v1/payroll/runs').send({ entityId: Number(oes.id), periodMonth: '2026-11' }))
        .status,
    ).toBe(409);
    const runId = created.body.data.id;

    const ready = await admin.agent.get(`/api/v1/payroll/runs/${runId}/readiness`);
    expect(ready.body.data.checks.map((x) => x.code)).toContain('ATTENDANCE_NOT_LOCKED');
    const manager = ready.body.data.people.find((p) => p.employee.id === Number(c.manager.employee.id));
    expect(manager.exceptions[0].code).toBe('NO_SALARY');

    const calc = await send(admin, 'post', `/api/v1/payroll/runs/${runId}/calculate`);
    expect(calc.status).toBe(200);
    expect(calc.body.data).toMatchObject({ people: 2, withExceptions: 1 }); // the manager has no salary
    const detail = await admin.agent.get(`/api/v1/payroll/runs/${runId}/employees/${c.report.employee.id}`);
    // 1 day absent = 1,000; PF 12% of the earned basic (15,000 × 29/30 = 14,500) = 1,740.
    expect(detail.body.data).toMatchObject({ gross: 30000, totalDeductions: 2740, netPay: 27260, lopDays: 1 });
    const lopLine = detail.body.data.lines.find((l) => l.sourceType === 'LOP');
    expect(lopLine).toMatchObject({ amount: 1000, basis: { days: [{ date: '2026-11-10', units: 1 }] } });

    const before = await PayrollLine.count();
    await send(admin, 'post', `/api/v1/payroll/runs/${runId}/calculate`);
    expect(await PayrollLine.count()).toBe(before);
    expect(await AuditLog.count({ where: { action: 'PAYROLL_CALCULATED' } })).toBe(2);
    const audit = await AuditLog.findOne({ where: { action: 'PAYROLL_CALCULATED' } });
    expect(JSON.stringify(audit.newValueJson)).not.toMatch(/27260/);
  });

  it('needs a payroll setting for the month and the payroll permission', async () => {
    const res = await send(admin, 'post', '/api/v1/payroll/runs').send({
      entityId: Number(oes.id),
      periodMonth: '2025-06',
    });
    expect(res.body.error.code).toBe('NO_PAYROLL_SETTING');
    const manager = await signIn(app, { user: c.manager.user });
    expect((await manager.agent.get(`/api/v1/payroll/runs?entityId=${oes.id}`)).status).toBe(403);
  });
});
