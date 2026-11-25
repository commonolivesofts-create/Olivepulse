import { beforeEach, describe, expect, it } from 'vitest';
import { Entity } from '../src/database/models/index.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 8E — leave calendar, balance report and register (rows 121, 176). */
const app = buildApp();
let c;
let admin;
let employee;
let manager;
let oes;
let casual;

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  await send(admin, 'post', '/api/v1/shifts').send({
    entityId: Number(oes.id),
    code: 'DAY',
    name: 'Day',
    startTime: '09:00',
    endTime: '17:30',
    breakMinutes: 30,
    minMinutes: 420,
    weekdays: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ weekdayIso: d, isWeekOff: d === 7 })),
  });
  casual = (
    await send(admin, 'post', '/api/v1/leave/types').send({ entityId: Number(oes.id), code: 'CL', name: 'Casual' })
  ).body.data;
  for (const person of [c.report, c.manager, c.peerReport]) {
    await send(admin, 'post', `/api/v1/employees/${person.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
    await send(admin, 'put', `/api/v1/employees/${person.employee.id}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });
    await send(admin, 'post', '/api/v1/leave/balances/opening').send({
      leaveTypeId: casual.id,
      employeeId: Number(person.employee.id),
      year: 2026,
      units: 5,
      reason: 'Opening',
    });
  }
  employee = await signIn(app, { user: c.report.user });
  manager = await signIn(app, { user: c.manager.user });
  const approved = (
    await send(employee, 'post', '/api/v1/leave/requests').send({
      entityId: Number(oes.id),
      leaveTypeId: casual.id,
      fromDate: '2026-12-07',
      toDate: '2026-12-08',
      reason: 'Trip',
    })
  ).body.data;
  await send(manager, 'post', `/api/v1/leave/requests/${approved.id}/decide`).send({ decision: 'APPROVE' });
  await send(employee, 'post', '/api/v1/leave/requests').send({
    entityId: Number(oes.id),
    leaveTypeId: casual.id,
    fromDate: '2026-12-10',
    toDate: '2026-12-10',
    toPart: 'FIRST_HALF',
    reason: 'Doctor',
  });
});

describe('leave calendar (row 121)', () => {
  it('shows approved and pending leave of the team; another manager sees only their own team', async () => {
    const res = await manager.agent.get(`/api/v1/leave/calendar?entityId=${oes.id}&month=2026-12`);
    const row = res.body.data.rows.find((r) => r.employee.id === Number(c.report.employee.id));
    const on = (date) => row.days.find((d) => d.date === date).leave;
    expect(on('2026-12-07')[0]).toMatchObject({ code: 'CL', status: 'APPROVED', part: 'FULL' });
    expect(on('2026-12-10')[0]).toMatchObject({ status: 'PENDING', part: 'FIRST_HALF' });
    expect(on('2026-12-09')).toEqual([]);
    expect(res.body.data.rows.some((r) => r.employee.id === Number(c.peerReport.employee.id))).toBe(false);
  });
});

describe('reports (row 176)', () => {
  it('balance report: taken, waiting and available from the ledger', async () => {
    const res = await admin.agent.get(`/api/v1/leave/reports/balances?entityId=${oes.id}&year=2026`);
    const mine = res.body.data.rows.find((r) => r.employeeId === Number(c.report.employee.id));
    expect(mine).toMatchObject({ opening: 5, taken: 2, balance: 3, pending: 0.5, available: 2.5 });
    const xlsx = await admin.agent.get(`/api/v1/leave/reports/balances?entityId=${oes.id}&year=2026&format=xlsx`);
    expect(xlsx.headers['content-type']).toMatch(/spreadsheetml/);
  });

  it('register as Excel; an employee cannot get team reports', async () => {
    const res = await admin.agent.get(
      `/api/v1/leave/reports/register?entityId=${oes.id}&from=2026-12-01&to=2026-12-31`,
    );
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/leave-register-2026-12-01-2026-12-31\.xlsx/);
    expect((await employee.agent.get(`/api/v1/leave/reports/balances?entityId=${oes.id}&year=2026`)).status).toBe(403);
    expect((await employee.agent.get(`/api/v1/leave/calendar?entityId=${oes.id}&month=2026-12`)).status).toBe(403);
  });
});
