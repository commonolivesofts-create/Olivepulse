import { beforeEach, describe, expect, it } from 'vitest';
import {
  AttendanceDay,
  AttendanceMonthLock,
  Entity,
  EmployeeLoan,
  PayrollAdjustment,
  PayrollRun,
} from '../src/database/models/index.js';
import { datesBetween } from '../src/modules/payroll/payrollEngine.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 10E — comparison, approval, lock, reopen and register (rows 158–160, 162). */
const app = buildApp();
let c;
let admin;
let oes;
let tdsType;

const post = (path, body) => send(admin, 'post', `/api/v1/payroll/${path}`).send({ entityId: Number(oes.id), ...body });
const reportId = () => Number(c.report.employee.id);
const lockAttendance = (month) =>
  AttendanceMonthLock.create({ entityId: oes.id, periodMonth: month, status: 'LOCKED' });
async function calculated(month) {
  const run = (await post('runs', { periodMonth: month })).body.data;
  await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/calculate`);
  return (await admin.agent.get(`/api/v1/payroll/runs/${run.id}`)).body.data.run;
}
const approve = (run, body = {}) =>
  send(admin, 'post', `/api/v1/payroll/runs/${run.id}/approve`).send({ rowVersion: run.rowVersion, ...body });

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  await send(admin, 'post', `/api/v1/employees/${reportId()}/entity-assignments`).send({
    entityId: Number(oes.id),
    isPrimary: true,
    effectiveFrom: '2026-01-01',
  });
  const basic = (await post('components', { code: 'BASIC', name: 'Basic', kind: 'EARNING' })).body.data;
  const tds = (await post('components', { code: 'TDS', name: 'Income tax', kind: 'DEDUCTION' })).body.data;
  const structure = (
    await post('structures', {
      code: 'STD',
      name: 'Standard',
      effectiveFrom: '2026-01-01',
      lines: [{ componentId: basic.id, calcMethod: 'BALANCE' }],
    })
  ).body.data;
  const salary = await post('salaries', {
    employeeId: reportId(),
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
  tdsType = (
    await post('adjustment-types', { code: 'TDS', name: 'Income tax (TDS)', kind: 'DEDUCTION', componentId: tds.id })
  ).body.data;
  for (const date of datesBetween('2026-10-01', '2026-11-30')) {
    await AttendanceDay.create({
      employeeId: reportId(),
      entityId: oes.id,
      attendanceDate: date,
      expectedMinutes: 480,
      payableUnits: 1,
      statusCode: 'PRESENT',
      ruleSnapshotJson: {},
      calculatedAt: new Date(),
    });
  }
});

describe('approve and lock (rows 159, 160)', () => {
  it('approval needs locked attendance and the version the approver reviewed', async () => {
    const run = await calculated('2026-11');
    let res = await approve(run);
    expect(res.body.error.code).toBe('NOT_READY');
    expect(res.body.error.message).toMatch(/Attendance for 2026-11 is not locked/);
    await lockAttendance('2026-11');
    res = await approve({ ...run, rowVersion: run.rowVersion - 1 });
    expect(res.body.error.code).toBe('STALE');
    res = await approve(run);
    expect(res.body.data.status).toBe('APPROVED');
    expect((await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/calculate`)).status).toBe(409);
  });

  it('locking marks charged entries and closes paid-off loans; reopening releases them again', async () => {
    await lockAttendance('2026-11');
    const tds = await post('adjustments', {
      employeeId: reportId(),
      periodMonth: '2026-11',
      adjustmentTypeId: tdsType.id,
      amount: 1000,
      explanation: 'Nov',
    });
    await send(admin, 'post', '/api/v1/payroll/adjustments/decision').send({
      ids: [tds.body.data.id],
      decision: 'APPROVE',
    });
    const loan = await post('loans', {
      employeeId: reportId(),
      loanType: 'ADVANCE',
      principal: 2000,
      instalment: 2000,
      startMonth: '2026-11',
      reason: 'Advance',
    });
    await send(admin, 'post', `/api/v1/payroll/loans/${loan.body.data.id}/decision`).send({ decision: 'APPROVE' });

    const run = await calculated('2026-11');
    await approve(run);
    const locked = await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/lock`).send({});
    expect(locked.body.data).toMatchObject({ status: 'LOCKED', loansClosed: 1 });
    expect((await PayrollAdjustment.findByPk(tds.body.data.id)).chargedRunId).toBe(run.id);
    expect((await EmployeeLoan.findByPk(loan.body.data.id)).status).toBe('CLOSED');
    // A locked month takes no new entries.
    const late = await post('adjustments', {
      employeeId: reportId(),
      periodMonth: '2026-11',
      adjustmentTypeId: tdsType.id,
      amount: 5,
      explanation: 'x',
    });
    expect(late.body.error.code).toBe('PAYROLL_CLOSED');

    expect((await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/reopen`).send({})).status).toBe(400);
    const reopened = await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/reopen`).send({
      reason: 'TDS correction',
    });
    expect(reopened.body.data.status).toBe('DRAFT');
    expect((await PayrollAdjustment.findByPk(tds.body.data.id)).chargedRunId).toBeNull();
    expect((await EmployeeLoan.findByPk(loan.body.data.id)).status).toBe('ACTIVE');
    expect((await PayrollRun.findByPk(run.id)).reopenReason).toBe('TDS correction');
  });
});

describe('comparison and register (rows 158, 162)', () => {
  it('compares with the previous month and exports one column per earning and deduction', async () => {
    await lockAttendance('2026-10');
    await calculated('2026-10');
    const tds = await post('adjustments', {
      employeeId: reportId(),
      periodMonth: '2026-11',
      adjustmentTypeId: tdsType.id,
      amount: 1500,
      explanation: 'Nov',
    });
    await send(admin, 'post', '/api/v1/payroll/adjustments/decision').send({
      ids: [tds.body.data.id],
      decision: 'APPROVE',
    });
    const nov = await calculated('2026-11');
    const compare = await admin.agent.get(`/api/v1/payroll/runs/${nov.id}/compare`);
    expect(compare.body.data.previousMonth).toBe('2026-10');
    expect(compare.body.data.rows[0]).toMatchObject({
      netPay: 28500,
      previousNet: 30000,
      netDifference: -1500,
      netChangePercent: -5,
    });

    const reg = await admin.agent.get(`/api/v1/payroll/runs/${nov.id}/register`);
    const headers = reg.body.data.columns.map(([, h]) => h);
    expect(headers).toEqual(expect.arrayContaining(['BASIC', 'Ded. TDS', 'Net pay']));
    const row = reg.body.data.rows[0];
    expect(row).toMatchObject({ gross: 30000, netPay: 28500, 'EARNING:BASIC': 30000, 'DEDUCTION:TDS': 1500 });
    const xlsx = await admin.agent.get(`/api/v1/payroll/runs/${nov.id}/register?format=xlsx`);
    expect(xlsx.headers['content-type']).toMatch(/spreadsheetml/);
  });

  it('the register needs the export permission and managers never see pay', async () => {
    const run = await calculated('2026-11');
    const manager = await signIn(app, { user: c.manager.user });
    expect((await manager.agent.get(`/api/v1/payroll/runs/${run.id}/register`)).status).toBe(403);
    expect((await manager.agent.get(`/api/v1/payroll/runs/${run.id}/compare`)).status).toBe(403);
  });
});
