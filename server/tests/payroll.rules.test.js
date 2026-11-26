import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, Entity } from '../src/database/models/index.js';
import { resolvePenaltyRule, resolvePayrollSetting } from '../src/modules/payroll/payrollRules.service.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 10B — payroll settings, statutory rules, penalty rules and adjustment types (rows 144–147, 149). */
const app = buildApp();
let c;
let admin;
let oes;
let comp;

const post = (path, body) => send(admin, 'post', `/api/v1/payroll/${path}`).send({ entityId: Number(oes.id), ...body });

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  await send(admin, 'post', `/api/v1/employees/${c.report.employee.id}/entity-assignments`).send({
    entityId: Number(oes.id),
    isPrimary: true,
    effectiveFrom: '2026-01-01',
  });
  comp = {};
  for (const [code, kind] of [
    ['BASIC', 'EARNING'],
    ['PF_EE', 'DEDUCTION'],
    ['PF_ER', 'EMPLOYER_CONTRIBUTION'],
    ['PT', 'DEDUCTION'],
    ['TDS', 'DEDUCTION'],
    ['BONUS', 'EARNING'],
  ]) {
    comp[code] = (await post('components', { code, name: code, kind })).body.data;
  }
});

describe('payroll settings (rows 144, 145)', () => {
  it('one setting per date; a fixed divisor needs its number of days', async () => {
    const base = {
      periodStartDay: 1,
      divisorMethod: 'CALENDAR_DAYS',
      rounding: 'NEAREST_RUPEE',
      effectiveFrom: '2026-01-01',
    };
    const year2025 = { effectiveFrom: '2025-01-01', effectiveTo: '2025-12-31' };
    expect((await post('settings', base)).status).toBe(201);
    expect((await post('settings', { ...base, effectiveFrom: '2026-06-01' })).status).toBe(409);
    const fixed = await post('settings', { ...base, divisorMethod: 'FIXED_DAYS', ...year2025 });
    expect(fixed.status).toBe(400);
    expect(fixed.body.error.details[0].field).toBe('fixedDivisor');
    expect(
      (await post('settings', { ...base, divisorMethod: 'FIXED_DAYS', fixedDivisor: 30, ...year2025 })).status,
    ).toBe(201);
    expect((await resolvePayrollSetting(oes.id, '2025-05-10')).fixedDivisor).toBe(30);
    expect((await resolvePayrollSetting(oes.id, '2026-05-10')).divisorMethod).toBe('CALENDAR_DAYS');
  });
});

describe('statutory rules (row 146)', () => {
  it('PF needs rates, base components and the right component types; nothing is pre-filled', async () => {
    expect((await admin.agent.get(`/api/v1/payroll/statutory-rules?entityId=${oes.id}`)).body.data).toEqual([]);
    const pf = {
      ruleType: 'PF',
      name: 'Provident fund',
      employeeRate: 12,
      employerRate: 12,
      baseComponentIds: [comp.BASIC.id],
      baseCeiling: 15000,
      deductionComponentId: comp.PF_EE.id,
      employerComponentId: comp.PF_ER.id,
      effectiveFrom: '2026-01-01',
    };
    let res = await post('statutory-rules', { ...pf, deductionComponentId: comp.BASIC.id });
    expect(res.body.error.details[0].field).toBe('deductionComponentId');
    res = await post('statutory-rules', { ...pf, employerComponentId: null });
    expect(res.body.error.details[0].field).toBe('employerComponentId');
    res = await post('statutory-rules', pf);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ employeeRate: 12, baseComponentIds: [comp.BASIC.id], baseCeiling: 15000 });
    expect((await post('statutory-rules', { ...pf, effectiveFrom: '2026-04-01' })).status).toBe(409);
  });

  it('Professional Tax uses slabs, with a different amount in one month; overlapping slabs are refused', async () => {
    const res = await post('statutory-rules', {
      ruleType: 'PT',
      name: 'Professional tax',
      deductionComponentId: comp.PT.id,
      effectiveFrom: '2026-01-01',
      slabs: [
        { fromAmount: 0, toAmount: 9999.99, amount: 0 },
        { fromAmount: 10000, amount: 200 },
        { fromAmount: 10000, amount: 300, month: 2 },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.data.slabs).toHaveLength(3);
    const bad = await send(admin, 'patch', `/api/v1/payroll/statutory-rules/${res.body.data.id}`).send({
      slabs: [
        { fromAmount: 0, toAmount: 15000, amount: 0 },
        { fromAmount: 10000, amount: 200 },
      ],
    });
    expect(bad.status).toBe(400);
    expect(await AuditLog.count({ where: { action: 'STATUTORY_RULE_CREATED' } })).toBe(1);
  });
});

describe('penalty rules (row 147)', () => {
  it('the employee rule wins over the entity rule; "after N times" needs N', async () => {
    const base = { penaltyType: 'LATE', effectiveFrom: '2026-01-01' };
    expect((await post('penalty-rules', { ...base, method: 'HALF_DAY_AFTER_N' })).status).toBe(400);
    expect((await post('penalty-rules', { ...base, method: 'HALF_DAY_AFTER_N', afterN: 3 })).status).toBe(201);
    expect((await post('penalty-rules', { ...base, method: 'PER_MINUTE' })).status).toBe(409);
    const own = await post('penalty-rules', {
      ...base,
      employeeId: Number(c.report.employee.id),
      method: 'FIXED_PER_DAY',
      value: 100,
      freeOccurrences: 2,
    });
    expect(own.status).toBe(201);
    expect((await resolvePenaltyRule(oes.id, c.report.employee.id, 'LATE', '2026-05-01')).method).toBe('FIXED_PER_DAY');
    expect((await resolvePenaltyRule(oes.id, c.admin.employee.id, 'LATE', '2026-05-01')).method).toBe(
      'HALF_DAY_AFTER_N',
    );
    const outsider = await post('penalty-rules', {
      ...base,
      employeeId: Number(c.peerReport.employee.id),
      method: 'NONE',
    });
    expect(outsider.status).toBe(400);
  });
});

describe('adjustment types (row 149)', () => {
  it('a TDS type linked to a deduction component; the component must match the kind', async () => {
    const tds = await post('adjustment-types', {
      code: 'TDS',
      name: 'Income tax (TDS)',
      kind: 'DEDUCTION',
      componentId: comp.TDS.id,
    });
    expect(tds.status).toBe(201);
    expect(tds.body.data.component.code).toBe('TDS');
    expect((await post('adjustment-types', { code: 'tds', name: 'Again', kind: 'DEDUCTION' })).status).toBe(409);
    const wrong = await post('adjustment-types', {
      code: 'BON',
      name: 'Bonus',
      kind: 'DEDUCTION',
      componentId: comp.BONUS.id,
    });
    expect(wrong.status).toBe(400);
  });

  it('only people with payroll setup permission see the rules', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    expect((await manager.agent.get(`/api/v1/payroll/settings?entityId=${oes.id}`)).status).toBe(403);
  });
});
