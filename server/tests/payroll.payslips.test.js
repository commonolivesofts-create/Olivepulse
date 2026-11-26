import { beforeEach, describe, expect, it } from 'vitest';
import { AttendanceDay, AttendanceMonthLock, Entity, Payslip } from '../src/database/models/index.js';
import { datesBetween } from '../src/modules/payroll/payrollEngine.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 10F — payslips, publishing, payment status and the employee's own payroll (rows 136–138, 163–165). */
const app = buildApp();
let c;
let admin;
let oes;
let run;

const post = (path, body) => send(admin, 'post', `/api/v1/payroll/${path}`).send({ entityId: Number(oes.id), ...body });
const reportId = () => Number(c.report.employee.id);
const binary = (req) =>
  req.buffer(true).parse((res, done) => {
    const chunks = [];
    res.on('data', (d) => chunks.push(d));
    res.on('end', () => done(null, Buffer.concat(chunks)));
  });

async function hrmsOn(person) {
  await send(admin, 'put', `/api/v1/employees/${person.employee.id}/module-access`).send({
    tasksEnabled: true,
    hrmsEnabled: true,
  });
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
  const structure = (
    await post('structures', {
      code: 'STD',
      name: 'Standard',
      effectiveFrom: '2026-01-01',
      lines: [{ componentId: basic.id, calcMethod: 'BALANCE' }],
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
  await AttendanceMonthLock.create({ entityId: oes.id, periodMonth: '2026-11', status: 'LOCKED' });
  run = (await post('runs', { periodMonth: '2026-11' })).body.data;
  await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/calculate`);
});

const approveRun = async () => {
  const fresh = (await admin.agent.get(`/api/v1/payroll/runs/${run.id}`)).body.data.run;
  return send(admin, 'post', `/api/v1/payroll/runs/${run.id}/approve`).send({ rowVersion: fresh.rowVersion });
};

describe('payslips (rows 163, 164)', () => {
  it('only from approved payroll; a PDF per person; withdraw and republish gives a new version', async () => {
    expect((await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/payslips/publish`).send({})).status).toBe(409);
    await approveRun();
    const published = await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/payslips/publish`).send({});
    expect(published.body.data).toMatchObject({ published: 2, already: 0 });
    expect(
      (await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/payslips/publish`).send({})).body.data.published,
    ).toBe(0);

    const list = await admin.agent.get(`/api/v1/payroll/runs/${run.id}/payslips`);
    const mine = list.body.data.rows.find((r) => r.employee.id === reportId());
    const file = await binary(admin.agent.get(`/api/v1/payroll/payslips/${mine.payslips[0].id}/file`));
    expect(file.headers['content-type']).toBe('application/pdf');
    expect(file.body.subarray(0, 5).toString()).toBe('%PDF-');

    await send(admin, 'post', `/api/v1/payroll/payslips/${mine.payslips[0].id}/withdraw`).send({ reason: 'Wrong TDS' });
    const again = await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/payslips/publish`).send({
      employeeIds: [reportId()],
    });
    expect(again.body.data.published).toBe(1);
    const versions = await Payslip.findAll({
      where: { payrollEmployeeId: mine.payrollEmployeeId },
      order: [['version', 'ASC']],
    });
    expect(versions.map((v) => [v.version, v.status])).toEqual([
      [1, 'WITHDRAWN'],
      [2, 'PUBLISHED'],
    ]);
  });

  it('reopening the payroll withdraws its payslips; recalculating keeps the history', async () => {
    await approveRun();
    await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/payslips/publish`).send({});
    await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/reopen`).send({ reason: 'Correction' });
    expect(await Payslip.count({ where: { status: 'PUBLISHED' } })).toBe(0);
    expect((await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/calculate`)).status).toBe(200);
    expect(await Payslip.count()).toBe(2);
  });
});

describe('my payroll (rows 136–138)', () => {
  it('an employee sees only their own published months and payslips — never a draft', async () => {
    await hrmsOn(c.report);
    const me = await signIn(app, { user: c.report.user });
    expect((await me.agent.get('/api/v1/me/payroll')).body.data).toEqual([]); // draft: nothing
    await approveRun();
    expect((await me.agent.get('/api/v1/me/payroll')).body.data).toEqual([]); // approved but not published
    await send(admin, 'post', `/api/v1/payroll/runs/${run.id}/payslips/publish`).send({});

    const months = (await me.agent.get('/api/v1/me/payroll')).body.data;
    expect(months).toHaveLength(1);
    expect(months[0]).toMatchObject({ periodMonth: '2026-11', netPay: 30000, payment: { status: 'PENDING' } });
    const detail = await me.agent.get(`/api/v1/me/payroll/${months[0].id}`);
    expect(detail.body.data.lines[0]).toMatchObject({ lineType: 'EARNING', code: 'BASIC', amount: 30000 });
    const pdf = await binary(me.agent.get(`/api/v1/me/payslips/${months[0].payslip.id}/file`));
    expect(pdf.status).toBe(200);

    // Someone else's payslip: not found.
    const list = await admin.agent.get(`/api/v1/payroll/runs/${run.id}/payslips`);
    const other = list.body.data.rows.find((r) => r.employee.id === Number(c.peerReport.employee.id));
    expect((await me.agent.get(`/api/v1/me/payslips/${other.payslips[0].id}/file`)).status).toBe(404);
    expect((await me.agent.get(`/api/v1/me/payroll/${other.payrollEmployeeId}`)).status).toBe(404);
  });
});

describe('payment status (row 165)', () => {
  it('records paid with a date and reference without changing the salary', async () => {
    expect(
      (
        await send(admin, 'put', `/api/v1/payroll/runs/${run.id}/payments`).send({
          employeeIds: [reportId()],
          status: 'PAID',
          paidOn: '2026-12-01',
        })
      ).status,
    ).toBe(409); // draft
    await approveRun();
    const noDate = await send(admin, 'put', `/api/v1/payroll/runs/${run.id}/payments`).send({
      employeeIds: [reportId()],
      status: 'PAID',
    });
    expect(noDate.status).toBe(400);
    const paid = await send(admin, 'put', `/api/v1/payroll/runs/${run.id}/payments`).send({
      employeeIds: [reportId()],
      status: 'PAID',
      paidOn: '2026-12-01',
      reference: 'NEFT-123',
    });
    expect(paid.body.data.count).toBe(1);
    const list = await admin.agent.get(`/api/v1/payroll/runs/${run.id}/payslips`);
    const row = list.body.data.rows.find((r) => r.employee.id === reportId());
    expect(row.payment).toMatchObject({
      status: 'PAID',
      paidAmount: 30000,
      paidOn: '2026-12-01',
      reference: 'NEFT-123',
    });
    expect(row.netPay).toBe(30000);
  });
});
