import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, Entity, EmployeeShiftAssignment } from '../src/database/models/index.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 7B — shifts, weekly offs, holidays, assignments and the schedule resolver (rows 39–48, 54, 91). */
const app = buildApp();
let c;
let admin;
let oes;

const WEEK = (overrides = {}) =>
  [1, 2, 3, 4, 5, 6, 7].map((weekdayIso) => ({ weekdayIso, isWeekOff: weekdayIso === 7, ...overrides[weekdayIso] }));

const createShift = (body) =>
  send(admin, 'post', '/api/v1/shifts').send({
    entityId: Number(oes.id),
    code: 'DAY',
    name: 'Day shift',
    startTime: '09:00',
    endTime: '17:30',
    breakMinutes: 30,
    minMinutes: 240,
    weekdays: WEEK(),
    ...body,
  });
const assign = (person, body) =>
  send(admin, 'post', '/api/v1/shift-assignments').send({
    entityId: Number(oes.id),
    employeeId: Number(person.employee.id),
    effectiveFrom: '2026-12-01',
    ...body,
  });
const month = (session, query) =>
  session.agent.get(`/api/v1/hrms/schedule?entityId=${oes.id}&month=2026-12${query ?? ''}`);
const inEntity = (person, from = '2026-01-01') =>
  send(admin, 'post', `/api/v1/employees/${person.employee.id}/entity-assignments`).send({
    entityId: Number(oes.id),
    isPrimary: true,
    effectiveFrom: from,
  });

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
});

describe('shift master (rows 39, 40, 45)', () => {
  it('creates a shift, fills expected minutes, makes the first one the default and audits', async () => {
    const res = await createShift();
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ code: 'DAY', expectedMinutes: 480, isDefault: true, isOvernight: false });
    expect(res.body.data.weekdays.filter((d) => d.isWeekOff).map((d) => d.weekdayIso)).toEqual([7]);
    expect(await AuditLog.count({ where: { action: 'SHIFT_CREATED' } })).toBe(1);
    expect((await createShift()).status).toBe(409); // same code in the entity
  });

  it('checks the timing: day shift must end after its start, overnight before; break must leave time', async () => {
    const backwards = await createShift({ code: 'X1', startTime: '22:00', endTime: '06:00' });
    expect(backwards.status).toBe(400);
    expect(backwards.body.error.details[0].field).toBe('endTime');

    const night = await createShift({ code: 'NIGHT', startTime: '22:00', endTime: '06:00', isOvernight: true });
    expect(night.status).toBe(201);
    expect(night.body.data.expectedMinutes).toBe(450);

    const noTime = await createShift({ code: 'X2', startTime: '09:00', endTime: '10:00', breakMinutes: 60 });
    expect(noTime.status).toBe(400);
    const allOff = await createShift({
      code: 'X3',
      weekdays: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ weekdayIso: d, isWeekOff: true })),
    });
    expect(allOff.body.error.details[0].field).toBe('weekdays');
  });

  it('cannot deactivate the default shift', async () => {
    const res = await createShift();
    const off = await send(admin, 'patch', `/api/v1/shifts/${res.body.data.id}`).send({ status: 'INACTIVE' });
    expect(off.body.error.code).toBe('SHIFT_IN_USE');
  });
});

describe('assignments (rows 41–43)', () => {
  it('needs the employee in the entity for the whole period', async () => {
    const shift = (await createShift()).body.data;
    const res = await assign(c.report, { shiftId: shift.id });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/Not assigned to OES/);
  });

  it('a new regular shift ends the open-ended one; other overlaps are refused', async () => {
    const day = (await createShift()).body.data;
    const night = (await createShift({ code: 'NIGHT', startTime: '22:00', endTime: '06:00', isOvernight: true })).body
      .data;
    await inEntity(c.report);
    expect((await assign(c.report, { shiftId: day.id })).status).toBe(201);

    const next = await assign(c.report, { shiftId: night.id, effectiveFrom: '2027-01-01' });
    expect(next.status).toBe(201);
    const rows = await EmployeeShiftAssignment.findAll({
      where: { employeeId: c.report.employee.id },
      order: [['id', 'ASC']],
    });
    expect(rows.map((r) => [r.effectiveFrom, r.effectiveTo])).toEqual([
      ['2026-12-01', '2026-12-31'],
      ['2027-01-01', null],
    ]);

    // Starting inside a closed range is a real overlap.
    const clash = await assign(c.report, { shiftId: night.id, effectiveFrom: '2026-12-15' });
    expect(clash.body.error.code).toBe('ASSIGNMENT_CONFLICT');
  });

  it('a temporary shift needs an end date and reason, and wins over the regular one', async () => {
    const day = (await createShift()).body.data;
    const night = (await createShift({ code: 'NIGHT', startTime: '22:00', endTime: '06:00', isOvernight: true })).body
      .data;
    await inEntity(c.report);
    await assign(c.report, { shiftId: day.id });

    const noEnd = await assign(c.report, {
      shiftId: night.id,
      assignmentType: 'TEMPORARY',
      effectiveFrom: '2026-12-10',
    });
    expect(noEnd.status).toBe(400);
    const temp = await assign(c.report, {
      shiftId: night.id,
      assignmentType: 'TEMPORARY',
      effectiveFrom: '2026-12-10',
      effectiveTo: '2026-12-11',
      reason: 'Exam duty',
    });
    expect(temp.status).toBe(201);

    const res = await month(admin, `&employeeId=${c.report.employee.id}`);
    const byDate = Object.fromEntries(res.body.data.days.map((d) => [d.date, d]));
    expect(byDate['2026-12-09']).toMatchObject({ dayType: 'WORKDAY', source: 'REGULAR', shift: { code: 'DAY' } });
    // Overnight: the night of the 10th ends on the 11th at 06:00 India time = 00:30 UTC.
    expect(byDate['2026-12-10']).toMatchObject({ source: 'TEMPORARY', shift: { code: 'NIGHT' } });
    expect(byDate['2026-12-10'].timing).toMatchObject({
      start: '22:00',
      end: '06:00',
      startAt: '2026-12-10T16:30:00.000Z',
      endAt: '2026-12-11T00:30:00.000Z',
    });
  });

  it('bulk: preview saves nothing; saving reports each person', async () => {
    const day = (await createShift()).body.data;
    await inEntity(c.report);
    await inEntity(c.indirect);
    const body = {
      entityId: Number(oes.id),
      shiftId: day.id,
      effectiveFrom: '2026-12-01',
      employeeIds: [Number(c.report.employee.id), Number(c.indirect.employee.id), Number(c.peerReport.employee.id)],
    };
    const preview = await send(admin, 'post', '/api/v1/shift-assignments/bulk').send(body);
    expect(preview.body.data.totals).toEqual({ ok: 2, saved: 0, conflict: 1, failed: 0 });
    expect(await EmployeeShiftAssignment.count()).toBe(0);

    const saved = await send(admin, 'post', '/api/v1/shift-assignments/bulk').send({ ...body, preview: false });
    expect(saved.body.data.totals).toEqual({ ok: 0, saved: 2, conflict: 1, failed: 0 });
    expect(await EmployeeShiftAssignment.count()).toBe(2);
  });
});

describe('holidays and the calendar (rows 46, 48)', () => {
  it('weekly offs, holidays, the default shift and days outside the entity', async () => {
    await createShift(); // default of OES, Sunday off
    await inEntity(c.report, '2026-12-05');
    await send(admin, 'post', '/api/v1/holidays').send({
      entityId: Number(oes.id),
      date: '2026-12-25',
      name: 'Christmas',
    });
    // A holiday on a Sunday that does not override the weekly off.
    await send(admin, 'post', '/api/v1/holidays').send({
      entityId: Number(oes.id),
      date: '2026-12-27',
      name: 'Local day',
    });
    expect(
      (
        await send(admin, 'post', '/api/v1/holidays').send({
          entityId: Number(oes.id),
          date: '2026-12-25',
          name: 'Dup',
        })
      ).status,
    ).toBe(409);

    const res = await month(admin, `&employeeId=${c.report.employee.id}`);
    const byDate = Object.fromEntries(res.body.data.days.map((d) => [d.date, d]));
    expect(byDate['2026-12-04'].dayType).toBe('NOT_ASSIGNED');
    expect(byDate['2026-12-07']).toMatchObject({ dayType: 'WORKDAY', source: 'DEFAULT' });
    expect(byDate['2026-12-13'].dayType).toBe('WEEK_OFF');
    expect(byDate['2026-12-25']).toMatchObject({ dayType: 'HOLIDAY', holiday: { name: 'Christmas' } });
    expect(byDate['2026-12-27'].dayType).toBe('WEEK_OFF');
    expect(res.body.data.holidays).toHaveLength(2);
  });

  it('an employee sees only their own calendar; a manager sees their team', async () => {
    await createShift();
    for (const p of [c.report, c.peerReport, c.manager]) await inEntity(p);
    await send(admin, 'put', `/api/v1/employees/${c.report.employee.id}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });
    await send(admin, 'put', `/api/v1/employees/${c.manager.employee.id}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });

    const employee = await signIn(app, { user: c.report.user });
    expect((await month(employee)).status).toBe(200);
    expect((await month(employee, `&employeeId=${c.peerReport.employee.id}`)).status).toBe(404);

    const manager = await signIn(app, { user: c.manager.user });
    expect((await month(manager, `&employeeId=${c.report.employee.id}`)).status).toBe(200);
    expect((await month(manager, `&employeeId=${c.peerReport.employee.id}`)).status).toBe(404);
    const team = await manager.agent.get(`/api/v1/hrms/schedule/team?entityId=${oes.id}&month=2026-12`);
    expect(team.body.data.rows.map((r) => r.employee.id).sort()).toEqual(
      [Number(c.manager.employee.id), Number(c.report.employee.id)].sort(),
    );
  });
});
