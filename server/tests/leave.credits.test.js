import { beforeEach, describe, expect, it } from 'vitest';
import { Entity, LeaveLedgerEntry } from '../src/database/models/index.js';
import { creditPeriod, runAutoCredits, yearEnd } from '../src/modules/leave/leaveCredits.service.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 8B — yearly / monthly credits, pro-rata, cap, idempotency, year end (rows 114, 115). */
const app = buildApp();
let c;
let admin;
let oes;
let casual;
let earned;

const join = (person, from) =>
  send(admin, 'post', `/api/v1/employees/${person.employee.id}/entity-assignments`).send({
    entityId: Number(oes.id),
    isPrimary: true,
    effectiveFrom: from,
  });
const balance = async (person, type, year) => {
  const res = await admin.agent.get(
    `/api/v1/leave/balances?entityId=${oes.id}&year=${year}&employeeId=${person.employee.id}`,
  );
  return res.body.data.types.find((t) => t.leaveType.id === type.id);
};

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  casual = (
    await send(admin, 'post', '/api/v1/leave/types').send({ entityId: Number(oes.id), code: 'CL', name: 'Casual' })
  ).body.data;
  earned = (
    await send(admin, 'post', '/api/v1/leave/types').send({ entityId: Number(oes.id), code: 'EL', name: 'Earned' })
  ).body.data;
  await send(admin, 'post', '/api/v1/leave/policies').send({
    leaveTypeId: casual.id,
    entitlementDays: 12,
    accrualCycle: 'YEARLY',
    carryForwardMax: 0,
    effectiveFrom: '2025-01-01',
  });
  await send(admin, 'post', '/api/v1/leave/policies').send({
    leaveTypeId: earned.id,
    entitlementDays: 15,
    accrualCycle: 'MONTHLY',
    maxBalance: 3,
    carryForwardMax: 2,
    effectiveFrom: '2025-01-01',
  });
  await join(c.report, '2025-01-01');
  await join(c.manager, '2026-10-15'); // joins in October
});

describe('credits (rows 114, 115)', () => {
  it('yearly credit in full, pro-rata for a mid-year joiner, and never twice', async () => {
    const res = await send(admin, 'post', '/api/v1/leave/credits/run').send({
      entityId: Number(oes.id),
      period: '2026',
    });
    expect(res.body.data).toMatchObject({ credited: 2, days: 15 }); // 12 + 3 (Oct–Dec = 3/12 of 12)
    expect((await balance(c.manager, casual, 2026)).accrued).toBe(3);

    const again = await send(admin, 'post', '/api/v1/leave/credits/run').send({
      entityId: Number(oes.id),
      period: '2026',
    });
    expect(again.body.data).toMatchObject({ credited: 0, alreadyDone: 2 });
    expect(await LeaveLedgerEntry.count({ where: { entryType: 'ACCRUAL', leaveTypeId: casual.id } })).toBe(2);
  });

  it('monthly credit of a twelfth, earned by any day in the month, capped by the maximum balance', async () => {
    const r1 = await creditPeriod(oes, '2026-10');
    expect(r1.credited).toBe(2); // the October joiner too
    expect((await balance(c.report, earned, 2026)).accrued).toBe(1.25);
    await creditPeriod(oes, '2026-11');
    await creditPeriod(oes, '2026-08');
    // Three credits would make 3.75; the third is cut to fit the maximum of 3.
    const report = await balance(c.report, earned, 2026);
    expect(report.balance).toBe(3);
    expect((await creditPeriod(oes, '2026-07')).capped).toBe(1); // only the report was in OES in July
  });

  it('refuses a future period', async () => {
    const res = await send(admin, 'post', '/api/v1/leave/credits/run').send({
      entityId: Number(oes.id),
      period: '2099',
    });
    expect(res.body.error.code).toBe('FUTURE_PERIOD');
  });
});

describe('year end (row 115)', () => {
  it('carries up to the maximum, expires the rest, once', async () => {
    await creditPeriod(oes, '2025'); // CL 12 for the report
    for (const m of ['2025-01', '2025-02']) await creditPeriod(oes, m); // EL 2.5
    const res = await send(admin, 'post', '/api/v1/leave/credits/year-end').send({
      entityId: Number(oes.id),
      year: 2025,
    });
    expect(res.status).toBe(200);
    expect(await balance(c.report, casual, 2025)).toMatchObject({ expired: -12, balance: 0 });
    // 2025 closes with the 2 days that open 2026 as "carried forward".
    expect(await balance(c.report, earned, 2025)).toMatchObject({ expired: -0.5, balance: 2 });
    expect(await balance(c.report, earned, 2026)).toMatchObject({ carriedForward: 2, balance: 2 });
    expect((await balance(c.report, casual, 2026)).carriedForward).toBe(0);

    const again = await yearEnd(oes, 2025);
    expect(again).toMatchObject({ carried: 0 });
    expect(await LeaveLedgerEntry.count({ where: { entryType: 'CARRY_FORWARD' } })).toBe(1);
  });

  it('refuses a year that has not ended', async () => {
    const res = await send(admin, 'post', '/api/v1/leave/credits/year-end').send({
      entityId: Number(oes.id),
      year: 2099,
    });
    expect(res.body.error.code).toBe('YEAR_NOT_FINISHED');
  });
});

describe('automatic credits', () => {
  it('does nothing while off; when on, fills what is missing', async () => {
    expect(await runAutoCredits({ now: new Date('2026-11-25T06:00:00Z') })).toEqual({ enabled: false });
    await send(admin, 'put', '/api/v1/leave/credits/settings').send({ autoEnabled: true });
    const run = await runAutoCredits({ now: new Date('2026-11-25T06:00:00Z') });
    const oesRun = run.entities.find((e) => e.code === 'OES');
    expect(oesRun.yearly.credited).toBe(2);
    expect(oesRun.monthly.credited).toBe(2);
    const second = await runAutoCredits({ now: new Date('2026-11-25T06:00:00Z') });
    expect(second.entities.find((e) => e.code === 'OES').yearly.alreadyDone).toBe(2);
  });
});
