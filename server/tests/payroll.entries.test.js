import ExcelJS from 'exceljs';
import { beforeEach, describe, expect, it } from 'vitest';
import { AttendanceDay, Entity, EmployeePenalty, PayrollAdjustment, PayrollRun } from '../src/database/models/index.js';
import { datesBetween } from '../src/modules/payroll/payrollEngine.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 10D — manual penalties, adjustments (incl. TDS import) and loans in the payroll (rows 148, 155–157). */
const app = buildApp();
let c;
let admin;
let oes;
let tdsType;

const post = (path, body) => send(admin, 'post', `/api/v1/payroll/${path}`).send({ entityId: Number(oes.id), ...body });
const reportId = () => Number(c.report.employee.id);

async function payslip(month) {
  let run = await PayrollRun.findOne({ where: { entityId: oes.id, periodMonth: month } });
  if (!run) run = { id: (await post('runs', { periodMonth: month })).body.data.id };
  const calc = await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/calculate`);
  expect(calc.status).toBe(200);
  return (await admin.agent.get(`/api/v1/payroll/runs/${run.id}/employees/${reportId()}`)).body.data;
}
const lineOf = (slip, type) => slip.lines.filter((l) => l.sourceType === type);

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  for (const p of [c.admin, c.report]) {
    await send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
  }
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
  for (const date of datesBetween('2026-11-01', '2026-12-31')) {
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

describe('manual penalties (rows 155, 156)', () => {
  const penalty = (body = {}) =>
    post('penalties', {
      employeeId: reportId(),
      penaltyDate: '2026-11-12',
      category: 'Uniform',
      amount: 500,
      reason: 'No uniform on duty',
      policyBasis: 'Staff handbook 4.2',
      ...body,
    });

  it('proposed → approved is charged once; an amendment replaces it; a reversal removes it', async () => {
    const p = await penalty();
    expect(p.status).toBe(201);
    expect((await penalty()).status).toBe(409); // duplicate
    expect(lineOf(await payslip('2026-11'), 'PENALTY')).toEqual([]); // not approved yet
    await send(admin, 'post', `/api/v1/payroll/penalties/${p.body.data.id}/decision`).send({ decision: 'APPROVE' });
    expect(lineOf(await payslip('2026-11'), 'PENALTY').map((l) => l.amount)).toEqual([500]);

    const amend = await send(admin, 'post', `/api/v1/payroll/penalties/${p.body.data.id}/amend`).send({
      amount: 300,
      reason: 'Reduced after review',
    });
    expect(amend.body.data).toMatchObject({ kind: 'AMENDMENT', previousAmount: 500, status: 'PROPOSED' });
    await send(admin, 'post', `/api/v1/payroll/penalties/${amend.body.data.id}/decision`).send({ decision: 'APPROVE' });
    expect((await EmployeePenalty.findByPk(p.body.data.id)).status).toBe('REVERSED');
    expect(lineOf(await payslip('2026-11'), 'PENALTY').map((l) => l.amount)).toEqual([300]);

    const reversal = await send(admin, 'post', `/api/v1/payroll/penalties/${amend.body.data.id}/reverse`).send({
      reason: 'Appeal accepted',
    });
    expect(reversal.body.data).toMatchObject({ kind: 'REVERSAL', status: 'REVERSED' });
    expect(lineOf(await payslip('2026-11'), 'PENALTY')).toEqual([]);
  });

  it('nobody decides a penalty on themselves; rejecting needs a reason', async () => {
    const own = await penalty({ employeeId: Number(c.admin.employee.id) });
    const res = await send(admin, 'post', `/api/v1/payroll/penalties/${own.body.data.id}/decision`).send({
      decision: 'APPROVE',
    });
    expect(res.body.error.code).toBe('SELF_APPROVAL');
    const other = await penalty();
    expect(
      (
        await send(admin, 'post', `/api/v1/payroll/penalties/${other.body.data.id}/decision`).send({
          decision: 'REJECT',
        })
      ).status,
    ).toBe(400);
  });
});

describe('adjustments and TDS (row 157, decision 3)', () => {
  it('only approved entries of the month are charged, as their component', async () => {
    const entry = await post('adjustments', {
      employeeId: reportId(),
      periodMonth: '2026-11',
      adjustmentTypeId: tdsType.id,
      amount: 2000,
      explanation: 'November TDS',
    });
    expect(entry.status).toBe(201);
    expect(lineOf(await payslip('2026-11'), 'ADJUSTMENT')).toEqual([]);
    await send(admin, 'post', '/api/v1/payroll/adjustments/decision').send({
      ids: [entry.body.data.id],
      decision: 'APPROVE',
    });
    const slip = await payslip('2026-11');
    expect(lineOf(slip, 'ADJUSTMENT')).toMatchObject([{ lineType: 'DEDUCTION', code: 'TDS', amount: 2000 }]);
    expect(slip.netPay).toBe(28000);
  });

  it('imports a month from Excel: nothing is saved when a row is wrong', async () => {
    const file = async (rows) => {
      const book = new ExcelJS.Workbook();
      const sheet = book.addWorksheet('TDS');
      sheet.addRow(['Employee code', 'Amount', 'Explanation']);
      rows.forEach((r) => sheet.addRow(r));
      return Buffer.from(await book.xlsx.writeBuffer());
    };
    const upload = async (rows) =>
      send(admin, 'post', '/api/v1/payroll/adjustments/import')
        .field('entityId', String(oes.id))
        .field('adjustmentTypeId', String(tdsType.id))
        .field('periodMonth', '2026-11')
        .attach('file', await file(rows), 'tds.xlsx');
    const code = c.report.employee.employeeCode;
    let res = await upload([
      [code, 1500, 'Nov'],
      ['NOBODY', 100, 'x'],
    ]);
    expect(res.body.data.saved).toBe(0);
    expect(res.body.data.errors[0]).toMatchObject({ rowNo: 3, error: 'No employee NOBODY in this entity.' });
    expect(await PayrollAdjustment.count()).toBe(0);
    res = await upload([[code, 1500, 'Nov']]);
    expect(res.status).toBe(201);
    expect(await PayrollAdjustment.count({ where: { status: 'PENDING' } })).toBe(1);
  });

  it('a locked payroll month takes no new entries', async () => {
    const run = (await post('runs', { periodMonth: '2026-11' })).body.data;
    await PayrollRun.update({ status: 'LOCKED' }, { where: { id: run.id } });
    const res = await post('adjustments', {
      employeeId: reportId(),
      periodMonth: '2026-11',
      adjustmentTypeId: tdsType.id,
      amount: 100,
      explanation: 'Late',
    });
    expect(res.body.error.code).toBe('PAYROLL_CLOSED');
  });
});

describe('loans and advances (row 148)', () => {
  it('instalments start after approval and never exceed the balance left after locked payrolls', async () => {
    const loan = await post('loans', {
      employeeId: reportId(),
      loanType: 'ADVANCE',
      principal: 3000,
      instalment: 2000,
      startMonth: '2026-11',
      reason: 'Medical advance',
    });
    expect(loan.body.data).toMatchObject({ status: 'PENDING', balance: 3000 });
    expect(lineOf(await payslip('2026-11'), 'LOAN')).toEqual([]);
    await send(admin, 'post', `/api/v1/payroll/loans/${loan.body.data.id}/decision`).send({ decision: 'APPROVE' });
    expect(lineOf(await payslip('2026-11'), 'LOAN').map((l) => l.amount)).toEqual([2000]);

    await PayrollRun.update({ status: 'LOCKED' }, { where: { periodMonth: '2026-11' } });
    const list = await admin.agent.get(`/api/v1/payroll/loans?entityId=${oes.id}`);
    expect(list.body.data[0]).toMatchObject({ recovered: 2000, balance: 1000 });
    expect(lineOf(await payslip('2026-12'), 'LOAN').map((l) => l.amount)).toEqual([1000]);
    const cancel = await send(admin, 'post', `/api/v1/payroll/loans/${loan.body.data.id}/decision`).send({
      decision: 'CANCEL',
      remark: 'Mistake',
    });
    expect(cancel.body.error.code).toBe('ALREADY_RECOVERED');
  });
});
