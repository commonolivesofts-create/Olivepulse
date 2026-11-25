import { beforeEach, describe, expect, it } from 'vitest';
import { AttendanceDay, Entity } from '../src/database/models/index.js';
import { calculateDay } from '../src/modules/hrms/attendanceEngine.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 8D — approved leave in attendance (row 118), half days, locked months. */
const app = buildApp();
let c;
let admin;
let employee;
let manager;
let oes;
let casual;
let unpaid;

const IST = (date, time) => {
  const [h, m] = time.split(':').map(Number);
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCMinutes(h * 60 + m - 330);
  return d.toISOString();
};

describe('engine with leave', () => {
  const day = {
    dayType: 'WORKDAY',
    holiday: null,
    timing: {
      startAt: IST('2026-11-02', '09:00'),
      endAt: IST('2026-11-02', '17:30'),
      breakMinutes: 30,
      expectedMinutes: 480,
      minMinutes: 420,
    },
  };
  const policy = {
    method: 'FIRST_LAST',
    breakMethod: 'FIXED',
    fullDayMinutes: null,
    halfDayMinutes: null,
    maxBreakMinutes: null,
    graceInMinutes: 10,
    graceOutMinutes: 5,
    overnightWindowMinutes: 240,
  };
  const p = (time) => ({ at: IST('2026-11-02', time), type: 'UNKNOWN' });

  it('a full day of paid leave is LEAVE and payable; unpaid is not', () => {
    expect(calculateDay({ day, policy, punches: [], leave: { units: 1, part: 'FULL', isPaid: true } })).toMatchObject({
      statusCode: 'LEAVE',
      payableUnits: 1,
      expectedMinutes: 0,
      needsReview: false,
    });
    expect(
      calculateDay({ day, policy, punches: [], leave: { units: 1, part: 'FULL', isPaid: false } }).payableUnits,
    ).toBe(0);
  });

  it('first-half leave: no lateness, the afternoon needs half the minimum', () => {
    const r = calculateDay({
      day,
      policy,
      punches: [p('13:30'), p('17:30')],
      leave: { units: 0.5, part: 'FIRST_HALF', isPaid: true },
    });
    expect(r).toMatchObject({ statusCode: 'PRESENT', payableUnits: 1, lateMinutes: 0, expectedMinutes: 240 });
    const none = calculateDay({ day, policy, punches: [], leave: { units: 0.5, part: 'FIRST_HALF', isPaid: true } });
    expect(none).toMatchObject({ statusCode: 'ABSENT', payableUnits: 0.5 });
  });
});

describe('approved leave in the stored days', () => {
  const apply = (body) =>
    send(employee, 'post', '/api/v1/leave/requests').send({
      entityId: Number(oes.id),
      leaveTypeId: casual.id,
      fromDate: '2026-11-02',
      toDate: '2026-11-02',
      reason: 'Personal work',
      ...body,
    });
  const dayRow = (date = '2026-11-02') =>
    AttendanceDay.findOne({ where: { employeeId: c.report.employee.id, attendanceDate: date } });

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
    await send(admin, 'post', '/api/v1/attendance-policies').send({
      entityId: Number(oes.id),
      name: 'Standard',
      method: 'FIRST_LAST',
      effectiveFrom: '2026-01-01',
    });
    casual = (
      await send(admin, 'post', '/api/v1/leave/types').send({ entityId: Number(oes.id), code: 'CL', name: 'Casual' })
    ).body.data;
    unpaid = (
      await send(admin, 'post', '/api/v1/leave/types').send({
        entityId: Number(oes.id),
        code: 'LWP',
        name: 'Without pay',
        isPaid: false,
        allowNegativeBalance: true,
      })
    ).body.data;
    for (const person of [c.report, c.manager]) {
      await send(admin, 'post', `/api/v1/employees/${person.employee.id}/entity-assignments`).send({
        entityId: Number(oes.id),
        isPrimary: true,
        effectiveFrom: '2026-01-01',
      });
      await send(admin, 'put', `/api/v1/employees/${person.employee.id}/module-access`).send({
        tasksEnabled: true,
        hrmsEnabled: true,
      });
    }
    await send(admin, 'post', '/api/v1/leave/balances/opening').send({
      leaveTypeId: casual.id,
      employeeId: Number(c.report.employee.id),
      year: 2026,
      units: 5,
      reason: 'Opening',
    });
    employee = await signIn(app, { user: c.report.user });
    manager = await signIn(app, { user: c.manager.user });
  });

  it('approving a past leave turns the day into On leave at once; cancelling turns it back', async () => {
    // First an absent day.
    await send(admin, 'post', '/api/v1/attendance/recalculate').send({
      entityId: Number(oes.id),
      from: '2026-11-02',
      to: '2026-11-02',
    });
    expect((await dayRow()).statusCode).toBe('ABSENT');

    const { id } = (await apply({})).body.data;
    expect((await dayRow()).statusCode).toBe('ABSENT'); // pending leave changes nothing
    await send(manager, 'post', `/api/v1/leave/requests/${id}/decide`).send({ decision: 'APPROVE' });
    expect(await dayRow()).toMatchObject({ statusCode: 'LEAVE', payableUnits: 1 });

    await send(admin, 'post', `/api/v1/leave/requests/${id}/cancel`).send({ reason: 'Came to work after all' });
    expect((await dayRow()).statusCode).toBe('ABSENT');
  });

  it('unpaid leave is LEAVE with nothing payable', async () => {
    const { id } = (await apply({ leaveTypeId: unpaid.id })).body.data;
    await send(manager, 'post', `/api/v1/leave/requests/${id}/decide`).send({ decision: 'APPROVE' });
    expect(await dayRow()).toMatchObject({ statusCode: 'LEAVE', payableUnits: 0 });
  });

  it('an approved or locked month refuses leave on its days', async () => {
    await send(admin, 'post', '/api/v1/attendance/recalculate').send({
      entityId: Number(oes.id),
      from: '2026-10-26',
      to: '2026-10-31',
    });
    // Make October resolvable: nobody else is in OES then except the two above, all calculated.
    await send(admin, 'post', '/api/v1/attendance/recalculate').send({
      entityId: Number(oes.id),
      from: '2026-10-01',
      to: '2026-10-25',
    });
    const approved = await send(admin, 'post', '/api/v1/attendance/months/approve').send({
      entityId: Number(oes.id),
      month: '2026-10',
    });
    expect(approved.status).toBe(200);
    const res = await apply({ fromDate: '2026-10-28', toDate: '2026-10-28' });
    expect(res.body.error.code).toBe('MONTH_LOCKED');
  });
});
