import { beforeEach, describe, expect, it } from 'vitest';
import {
  AuditLog,
  EmployeePayrollProfile,
  EmployeeSalaryAssignment,
  Entity,
  sequelize,
} from '../src/database/models/index.js';
import { decryptPayrollSecret } from '../src/services/secretBox.js';
import { FormulaError, calculateStructure, parseFormula } from '../src/modules/payroll/salaryFormula.js';
import { buildApp, createCompany, createPerson, resetData, send, signIn } from './helpers.js';

/** Stage 10A — salary components, structures, employee salaries, revisions, holds, payroll profiles (rows 140–143). */
const app = buildApp();
let c;
let admin;
let oes;
let comp;
let structure;

const component = (code, kind = 'EARNING', extra = {}) =>
  send(admin, 'post', '/api/v1/payroll/components').send({
    entityId: Number(oes.id),
    code,
    name: code,
    kind,
    ...extra,
  });
const propose = (body, session = admin) =>
  send(session, 'post', '/api/v1/payroll/salaries').send({
    entityId: Number(oes.id),
    employeeId: Number(c.report.employee.id),
    structureId: structure.id,
    baseAmount: 50000,
    effectiveFrom: '2026-04-01',
    changeType: 'INITIAL',
    reason: 'Joining salary',
    ...body,
  });
const decide = (id, decision = 'APPROVE', session = admin, remark) =>
  send(session, 'post', `/api/v1/payroll/salaries/${id}/decision`).send({ decision, ...(remark ? { remark } : {}) });

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  for (const p of [c.admin, c.report, c.manager]) {
    await send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
  }
  comp = {};
  for (const [code, kind] of [
    ['BASIC', 'EARNING'],
    ['HRA', 'EARNING'],
    ['SPECIAL', 'EARNING'],
    ['PF_ER', 'EMPLOYER_CONTRIBUTION'],
  ]) {
    comp[code] = (await component(code, kind)).body.data;
  }
  structure = (
    await send(admin, 'post', '/api/v1/payroll/structures').send({
      entityId: Number(oes.id),
      code: 'STD',
      name: 'Standard',
      effectiveFrom: '2026-01-01',
      lines: [
        { componentId: comp.BASIC.id, calcMethod: 'PERCENT', percent: 40 },
        { componentId: comp.HRA.id, calcMethod: 'PERCENT', percent: 50, percentOfComponentId: comp.BASIC.id },
        { componentId: comp.SPECIAL.id, calcMethod: 'BALANCE' },
        { componentId: comp.PF_ER.id, calcMethod: 'FORMULA', formula: 'ROUND(MIN(BASIC, 15000) * 0.12)' },
      ],
    })
  ).body.data;
});

describe('formula calculator (row 141)', () => {
  it('parses safely, refuses anything that is not maths, and finds loops', () => {
    expect(() => parseFormula('BASIC * 2 + process.exit()')).toThrow(FormulaError);
    expect(() => parseFormula('EVAL(1)')).toThrow(/Unknown function/);
    expect(() =>
      calculateStructure(
        [
          { code: 'A', kind: 'EARNING', calcMethod: 'FORMULA', formula: 'B + 1' },
          { code: 'B', kind: 'EARNING', calcMethod: 'FORMULA', formula: 'A * 2' },
        ],
        1000,
      ),
    ).toThrow(/loop: A → B → A/);
  });
});

describe('components and structures (rows 140, 141)', () => {
  it('codes are unique per entity and must work inside formulas', async () => {
    expect((await component('basic')).status).toBe(409);
    expect((await component('1ST')).status).toBe(400);
    expect((await component('A-B')).status).toBe(400);
  });

  it('calculates a structure for a gross: percent, percent of a component, formula and balance', async () => {
    const res = await admin.agent.get(`/api/v1/payroll/structures/${structure.id}/preview?gross=50000`);
    expect(res.status).toBe(200);
    const amount = Object.fromEntries(res.body.data.lines.map((l) => [l.code, l.amount]));
    expect(amount).toEqual({ BASIC: 20000, HRA: 10000, SPECIAL: 20000, PF_ER: 1800 });
    expect(res.body.data.totals).toEqual({ earnings: 50000, deductions: 0, employer: 1800 });
  });

  it('refuses a loop, an unknown code and a second balance when saving', async () => {
    const save = (lines) => send(admin, 'patch', `/api/v1/payroll/structures/${structure.id}`).send({ lines });
    let res = await save([
      { componentId: comp.BASIC.id, calcMethod: 'FORMULA', formula: 'HRA * 2' },
      { componentId: comp.HRA.id, calcMethod: 'FORMULA', formula: 'BASIC / 2' },
    ]);
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].message).toMatch(/loop/);
    res = await save([{ componentId: comp.BASIC.id, calcMethod: 'FORMULA', formula: 'GROSS * 0.4 + BONUS' }]);
    expect(res.body.error.details[0].message).toMatch(/BONUS, which is not in this structure/);
    res = await save([
      { componentId: comp.BASIC.id, calcMethod: 'BALANCE' },
      { componentId: comp.HRA.id, calcMethod: 'BALANCE' },
    ]);
    expect(res.body.error.details[0].message).toMatch(/Only one component/);
  });

  it('a component used in a structure keeps its code and type', async () => {
    const res = await send(admin, 'patch', `/api/v1/payroll/components/${comp.BASIC.id}`).send({ code: 'BAS' });
    expect(res.status).toBe(400);
  });
});

describe('employee salaries and revisions (rows 142, 143)', () => {
  it('proposes, approves, then a revision closes the previous salary and keeps the history', async () => {
    const first = await propose();
    expect(first.status).toBe(201);
    expect((await decide(first.body.data.id)).body.data.status).toBe('APPROVED');

    expect((await propose({ changeType: 'INCREASE', baseAmount: 45000, effectiveFrom: '2026-10-01' })).status).toBe(
      400,
    ); // not an increase
    expect((await propose({ changeType: 'INCREASE', baseAmount: 55000, effectiveFrom: '2026-03-01' })).status).toBe(
      400,
    ); // before the current one: history is never rewritten
    const raise = await propose({
      changeType: 'INCREASE',
      baseAmount: 55000,
      effectiveFrom: '2026-10-01',
      reason: 'Annual',
    });
    expect((await propose({ changeType: 'INCREASE', baseAmount: 60000, effectiveFrom: '2026-11-01' })).status).toBe(
      409,
    ); // one pending at a time
    await decide(raise.body.data.id);

    const old = await EmployeeSalaryAssignment.findByPk(first.body.data.id);
    expect(old.effectiveTo).toBe('2026-09-30');
    const res = await admin.agent.get(
      `/api/v1/payroll/salaries/${c.report.employee.id}?entityId=${oes.id}&date=2026-10-15`,
    );
    expect(res.body.data.history[0]).toMatchObject({ baseAmount: 55000, previousAmount: 50000, changePercent: 10 });
    expect(res.body.data.current.lines.find((l) => l.code === 'BASIC').amount).toBe(22000);
    // The audit never stores the amounts.
    const audit = await AuditLog.findOne({ where: { action: 'SALARY_PROPOSED' } });
    expect(JSON.stringify(audit.newValueJson)).not.toMatch(/50000/);
  });

  it('nobody approves their own salary; rejecting needs a reason', async () => {
    const own = await propose({ employeeId: Number(c.admin.employee.id) });
    const res = await decide(own.body.data.id);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('SELF_APPROVAL');
    const other = await propose();
    expect((await decide(other.body.data.id, 'REJECT')).status).toBe(400);
    expect((await decide(other.body.data.id, 'REJECT', admin, 'Wrong amount')).body.data.status).toBe('REJECTED');
  });

  it('salaries are confidential: refused without the permission, 404 outside the data scope', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    expect((await manager.agent.get(`/api/v1/payroll/salaries?entityId=${oes.id}`)).status).toBe(403);

    // Granted to Managers, a manager sees only their own team.
    await sequelize.query(
      `INSERT IGNORE INTO role_permissions (role_id, permission_id)
       SELECT r.id, p.id FROM roles r, permissions p JOIN resources res ON res.id = p.resource_id
       WHERE r.code = 'MANAGER' AND res.code = 'salaries' AND p.action_code = 'view'`,
    );
    const outsider = await createPerson();
    await send(admin, 'post', `/api/v1/employees/${outsider.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
    // HRMS must be on for the manager (module groups), as for every HRMS permission.
    await send(admin, 'put', `/api/v1/employees/${c.manager.employee.id}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });
    const again = await signIn(app, { user: c.manager.user });
    expect((await again.agent.get(`/api/v1/payroll/salaries/${outsider.employee.id}?entityId=${oes.id}`)).status).toBe(
      404,
    );
    expect((await again.agent.get(`/api/v1/payroll/salaries/${c.report.employee.id}?entityId=${oes.id}`)).status).toBe(
      200,
    );
  });
});

describe('holds and payroll profiles (row 143)', () => {
  it('holds a salary once, then releases it with a reason', async () => {
    const body = {
      entityId: Number(oes.id),
      employeeId: Number(c.report.employee.id),
      fromMonth: '2026-11',
      reason: 'Exit pending',
    };
    const hold = await send(admin, 'post', '/api/v1/payroll/holds').send(body);
    expect(hold.status).toBe(201);
    expect((await send(admin, 'post', '/api/v1/payroll/holds').send(body)).status).toBe(409);
    const list = await admin.agent.get(`/api/v1/payroll/salaries?entityId=${oes.id}`);
    expect(list.body.data.find((r) => r.employee.id === Number(c.report.employee.id)).onHold).toBe(true);
    const released = await send(admin, 'post', `/api/v1/payroll/holds/${hold.body.data.id}/release`).send({
      reason: 'Cleared',
    });
    expect(released.status).toBe(200);
  });

  it('stores the bank account encrypted and only ever shows the last 4 digits', async () => {
    const res = await send(admin, 'put', `/api/v1/payroll/profiles/${c.report.employee.id}`).send({
      entityId: Number(oes.id),
      pan: 'abcde1234f',
      uan: '100200300400',
      pfApplicable: true,
      esicApplicable: false,
      ptApplicable: true,
      bankName: 'State Bank',
      bankAccount: '123456789012',
      ifsc: 'sbin0001234',
      accountHolder: 'Test Person',
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      pan: 'ABCDE1234F',
      ifsc: 'SBIN0001234',
      bankAccountHint: '9012',
      hasBankAccount: true,
    });
    expect(JSON.stringify(res.body)).not.toMatch(/123456789012/);
    const row = await EmployeePayrollProfile.findByPk(c.report.employee.id);
    expect(row.bankAccountEnc).not.toMatch(/123456789012/);
    expect(decryptPayrollSecret(row.bankAccountEnc)).toBe('123456789012');
    const audit = await AuditLog.findOne({ where: { action: 'PAYROLL_PROFILE_UPDATED' } });
    expect(JSON.stringify(audit.newValueJson)).not.toMatch(/123456789012/);

    const bad = await send(admin, 'put', `/api/v1/payroll/profiles/${c.report.employee.id}`).send({
      entityId: Number(oes.id),
      pan: 'NOTAPAN',
      pfApplicable: false,
      esicApplicable: false,
      ptApplicable: false,
    });
    expect(bad.status).toBe(400);
  });
});
