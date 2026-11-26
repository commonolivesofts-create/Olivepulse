import { beforeEach, describe, expect, it } from 'vitest';
import {
  AttendanceDay,
  AttendanceMonthLock,
  EmployeeLoan,
  Entity,
  LeaveLedgerEntry,
  PayrollRun,
} from '../src/database/models/index.js';
import { datesBetween } from '../src/modules/payroll/payrollEngine.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 10G — payroll queries, bank export, reconciliation, full and final settlement (rows 139, 166–168). */
const app = buildApp();
let c;
let admin;
let oes;

const post = (path, body) => send(admin, 'post', `/api/v1/payroll/${path}`).send({ entityId: Number(oes.id), ...body });
const reportId = () => Number(c.report.employee.id);

async function lockedNovember() {
  await AttendanceMonthLock.create({ entityId: oes.id, periodMonth: '2026-11', status: 'LOCKED' });
  const run = (await post('runs', { periodMonth: '2026-11' })).body.data;
  await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/calculate`);
  const fresh = (await admin.agent.get(`/api/v1/payroll/runs/${run.id}`)).body.data.run;
  await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/approve`).send({ rowVersion: fresh.rowVersion });
  await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/lock`).send({});
  return run;
}

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  for (const p of [c.report, c.peerReport]) {
    await send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
  }
  const basic = (await post('components', { code: 'BASIC', name: 'Basic', kind: 'EARNING' })).body.data;
  const special = (await post('components', { code: 'SPECIAL', name: 'Special', kind: 'EARNING' })).body.data;
  const structure = (
    await post('structures', {
      code: 'STD',
      name: 'Standard',
      effectiveFrom: '2026-01-01',
      lines: [
        { componentId: basic.id, calcMethod: 'PERCENT', percent: 52 },
        { componentId: special.id, calcMethod: 'BALANCE' },
      ],
    })
  ).body.data;
  for (const p of [c.report, c.peerReport]) {
    const salary = await post('salaries', {
      employeeId: Number(p.employee.id),
      structureId: structure.id,
      baseAmount: 30000,
      effectiveFrom: '2026-01-01',
      changeType: 'INITIAL',
      reason: 'Joining',
    });
    await send(admin, 'post', `/api/v1/payroll/salaries/${salary.body.data.id}/decision`).send({ decision: 'APPROVE' });
    for (const date of datesBetween('2026-11-01', '2026-11-30')) {
      await AttendanceDay.create({
        employeeId: p.employee.id,
        entityId: oes.id,
        attendanceDate: date,
        expectedMinutes: 480,
        payableUnits: 1,
        statusCode: 'PRESENT',
        ruleSnapshotJson: {},
        calculatedAt: new Date(),
      });
    }
  }
  await post('settings', {
    periodStartDay: 1,
    divisorMethod: 'CALENDAR_DAYS',
    rounding: 'NONE',
    effectiveFrom: '2026-01-01',
  });
  await send(admin, 'put', `/api/v1/payroll/profiles/${reportId()}`).send({
    entityId: Number(oes.id),
    pfApplicable: false,
    esicApplicable: false,
    ptApplicable: false,
    bankName: 'State Bank',
    bankAccount: '00123456789',
    ifsc: 'SBIN0001234',
    accountHolder: 'Report Person',
  });
});

describe('payroll queries (row 139)', () => {
  it('an employee asks about a published month; payroll answers; nobody else sees it', async () => {
    const run = await lockedNovember();
    await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/payslips/publish`).send({});
    await send(admin, 'put', `/api/v1/employees/${reportId()}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });
    const me = await signIn(app, { user: c.report.user });
    const month = (await me.agent.get('/api/v1/me/payroll')).body.data[0];
    const asked = await send(me, 'post', '/api/v1/me/payroll-queries').send({
      payrollEmployeeId: month.id,
      issueType: 'DEDUCTION',
      description: 'Why was PF not deducted?',
    });
    expect(asked.status).toBe(201);
    expect(asked.body.data).toMatchObject({ status: 'OPEN', periodMonth: '2026-11' });

    const list = await admin.agent.get(`/api/v1/payroll/queries?entityId=${oes.id}`);
    expect(list.body.data).toHaveLength(1);
    const answered = await send(admin, 'post', `/api/v1/payroll/queries/${asked.body.data.id}/respond`).send({
      status: 'RESOLVED',
      response: 'PF does not apply to you yet.',
    });
    expect(answered.body.data.status).toBe('RESOLVED');
    expect((await me.agent.get('/api/v1/me/payroll-queries')).body.data[0].response).toMatch(/PF does not apply/);

    // Someone else's month: not found.
    const list2 = await admin.agent.get(`/api/v1/payroll/runs/${run.id}/payslips`);
    const other = list2.body.data.rows.find((r) => r.employee.id === Number(c.peerReport.employee.id));
    const res = await send(me, 'post', '/api/v1/me/payroll-queries').send({
      payrollEmployeeId: other.payrollEmployeeId,
      issueType: 'OTHER',
      description: 'Not mine',
    });
    expect(res.status).toBe(404);
  });
});

describe('bank export and reconciliation (rows 166, 167)', () => {
  it('only from a locked payroll, only people with bank details; the file is made again on download', async () => {
    const run = await lockedNovember();
    const made = await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/bank-exports`).send({ format: 'CSV' });
    expect(made.status).toBe(201);
    expect(made.body.data).toMatchObject({ employeeCount: 1, totalAmount: 30000 });
    expect(made.body.data.skipped[0]).toMatchObject({ reason: 'No bank account or IFSC.' });
    const file = await admin.agent.get(`/api/v1/payroll/bank-exports/${made.body.data.id}/file`);
    expect(file.text).toMatch(/Report Person,.*,00123456789,SBIN0001234,State Bank,30000\.00,SAL-2026-11-/);

    // Marking the person paid changes what can be exported: the old file is no longer valid.
    await send(admin, 'put', `/api/v1/payroll/runs/${run.id}/payments`).send({
      employeeIds: [reportId()],
      status: 'PAID',
      paidOn: '2026-12-01',
      paidAmount: 29000,
      remarks: 'Advance already paid',
    });
    expect((await admin.agent.get(`/api/v1/payroll/bank-exports/${made.body.data.id}/file`)).body.error.code).toBe(
      'CHANGED',
    );

    const rec = await admin.agent.get(`/api/v1/payroll/runs/${run.id}/reconciliation`);
    const mine = rec.body.data.rows.find((r) => r.employee.id === reportId());
    expect(mine).toMatchObject({
      payable: 30000,
      paid: 29000,
      difference: 1000,
      result: 'DIFFERENCE',
      reason: 'Advance already paid',
    });
    expect(rec.body.data.rows.find((r) => r.employee.id === Number(c.peerReport.employee.id)).result).toBe('UNPAID');
  });
});

describe('full and final settlement (row 168, decisions 6–8)', () => {
  it('salary up to the exit date, leave encashed at Basic ÷ 26, loan balance recovered; approval takes the person out of payroll', async () => {
    const pl = (
      await send(admin, 'post', '/api/v1/leave/types').send({
        entityId: Number(oes.id),
        code: 'PL',
        name: 'Privilege leave',
        isPaid: true,
      })
    ).body.data;
    await send(admin, 'post', '/api/v1/leave/balances/opening').send({
      leaveTypeId: pl.id,
      employeeId: reportId(),
      year: 2026,
      units: 10,
      reason: 'Opening',
    });
    const loan = await post('loans', {
      employeeId: reportId(),
      loanType: 'LOAN',
      principal: 5000,
      instalment: 1000,
      startMonth: '2026-12',
      reason: 'Loan',
    });
    await send(admin, 'post', `/api/v1/payroll/loans/${loan.body.data.id}/decision`).send({ decision: 'APPROVE' });

    const draft = await post('settlements', {
      employeeId: reportId(),
      exitDate: '2026-11-15',
      reason: 'Resigned',
      encash: [{ leaveTypeId: pl.id, days: 5 }],
      otherDeductions: 500,
    });
    expect(draft.status).toBe(201);
    // 15 of 30 days: 30,000 − 15,000 loss of pay = 15,000; Basic 15,600 ÷ 26 = 600 a day × 5 = 3,000.
    expect(draft.body.data).toMatchObject({
      salaryDue: 15000,
      leaveEncashmentDays: 5,
      leaveEncashmentAmount: 3000,
      loanRecovery: 5000,
      otherDeductions: 500,
      netAmount: 12500,
      status: 'DRAFT',
    });
    const tooMany = await post('settlements', {
      employeeId: Number(c.peerReport.employee.id),
      exitDate: '2026-11-15',
      reason: 'Left',
      encash: [{ leaveTypeId: pl.id, days: 2 }],
    });
    expect(tooMany.status).toBe(400); // no balance

    const approved = await send(admin, 'post', `/api/v1/payroll/settlements/${draft.body.data.id}/decision`).send({
      decision: 'APPROVE',
    });
    expect(approved.body.data.status).toBe('APPROVED');
    expect(await LeaveLedgerEntry.count({ where: { employeeId: reportId(), units: -5 } })).toBe(1);

    const run = (await post('runs', { periodMonth: '2026-11' })).body.data;
    await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/calculate`);
    const people = (await admin.agent.get(`/api/v1/payroll/runs/${run.id}`)).body.data.employees;
    expect(people.map((p) => p.employee.id)).toEqual([Number(c.peerReport.employee.id)]);

    await send(admin, 'post', `/api/v1/payroll/settlements/${draft.body.data.id}/decision`).send({
      decision: 'PAID',
      paidOn: '2026-11-30',
    });
    expect((await EmployeeLoan.findByPk(loan.body.data.id)).status).toBe('CLOSED');
    expect(await PayrollRun.count()).toBe(1);
  });
});
