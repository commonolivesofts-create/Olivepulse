import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AttendanceDay,
  AttendanceMonthLock,
  AttendancePunch,
  BiometricCollector,
  BiometricRawPunch,
  Entity,
  OperationalAlert,
  RequestType,
} from '../src/database/models/index.js';
import { runChecks } from '../src/modules/alerts/alerts.service.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/**
 * Stage 15B — HRMS acceptance (row 193): whole journeys across modules, from the device to attendance, requests,
 * alerts and locks. The single-module rules are tested in each module's own file (see docs/testing/hrms-acceptance.md).
 */
const app = buildApp();
let c;
let admin;
let oes;
let key;
let gate;
let collectorId;

const machine = (path, body) =>
  request(app).post(`/api/v1/collector/v1/${path}`).set('Authorization', `Bearer ${key}`).send(body);
const upload = (records, batchKey) => machine('punches', { batchKey, records });
const rec = (n, deviceUserId, deviceTime) => ({
  observationKey: `obs-${n}`,
  deviceCode: 'OES-GATE',
  deviceUserId,
  deviceTime,
});
const beat = () =>
  machine('heartbeat', { version: '1.0.0', uptimeSeconds: 60, queue: { pending: 0, failed: 0 }, devices: [] });
const dayOf = (person, date) =>
  AttendanceDay.findOne({ where: { employeeId: person.employee.id, attendanceDate: date } });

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
    graceInMinutes: 10,
    effectiveFrom: '2026-01-01',
  });
  for (const p of [c.report, c.manager]) {
    await send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
    await send(admin, 'put', `/api/v1/employees/${p.employee.id}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });
  }
  const collector = await send(admin, 'post', '/api/v1/biometric/collectors').send({
    code: 'oes-pc',
    machineLabel: 'Office PC',
  });
  key = collector.body.data.key;
  collectorId = collector.body.data.collector.id;
  gate = (
    await send(admin, 'post', '/api/v1/biometric/devices').send({
      entityId: Number(oes.id),
      collectorId,
      code: 'oes-gate',
      name: 'Gate',
      model: 'eSSL K90',
      ipAddress: '192.168.1.201',
      goLiveAt: '2026-10-01T00:00:00+05:30',
    })
  ).body.data;
  for (const [person, deviceUserId] of [
    [c.report, '101'],
    [c.manager, '102'],
  ]) {
    await send(admin, 'post', '/api/v1/biometric/mappings').send({
      deviceId: gate.id,
      employeeId: Number(person.employee.id),
      deviceUserId,
      effectiveFrom: '2026-01-01',
    });
  }
});

describe('device to attendance (rows 71–77, 91, 193)', () => {
  it('retries and overlapping uploads are stored once; a night shift crosses midnight on its start date', async () => {
    // A day worker and a night worker.
    const night = (
      await send(admin, 'post', '/api/v1/shifts').send({
        entityId: Number(oes.id),
        code: 'NIGHT',
        name: 'Night',
        startTime: '22:00',
        endTime: '06:00',
        isOvernight: true,
        minMinutes: 420,
        weekdays: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ weekdayIso: d, isWeekOff: false })),
      })
    ).body.data;
    await send(admin, 'post', '/api/v1/shift-assignments').send({
      entityId: Number(oes.id),
      employeeId: Number(c.manager.employee.id),
      shiftId: night.id,
      effectiveFrom: '2026-11-01',
    });

    const first = [rec(1, '101', '2026-11-02 09:05:00'), rec(2, '102', '2026-11-02 21:58:00')];
    expect((await upload(first, 'batch-1')).status).toBe(200);
    // The collector did not hear back and sends the same batch again, then an overlapping one.
    await upload(first, 'batch-1');
    await upload(
      [
        rec(2, '102', '2026-11-02 21:58:00'),
        rec(3, '101', '2026-11-02 17:40:00'),
        rec(4, '102', '2026-11-03 06:04:00'),
      ],
      'batch-2',
    );

    expect(await BiometricRawPunch.count()).toBe(4); // every physical scan once
    expect(await AttendancePunch.count({ where: { source: 'BIOMETRIC', voidedAt: null } })).toBe(4);
    expect((await dayOf(c.report, '2026-11-02')).statusCode).toBe('PRESENT');
    const nightDay = await dayOf(c.manager, '2026-11-02'); // 06:04 next morning belongs to the 2nd
    expect(nightDay.statusCode).toBe('PRESENT');
    expect(await dayOf(c.manager, '2026-11-03')).toBeNull();
  });
});

describe('collector outage and recovery (rows 65–69, 81–83, 191, 193)', () => {
  it('a silent collector raises one alert; recovery fills the gap; the alert closes when it is back', async () => {
    await beat();
    await BiometricCollector.update(
      { lastHeartbeatAt: new Date(Date.now() - 40 * 60000) },
      { where: { id: collectorId } },
    );
    await runChecks();
    await runChecks();
    expect(await OperationalAlert.count({ where: { alertType: 'COLLECTOR_OFFLINE', status: 'OPEN' } })).toBe(1);

    // HR asks for the missing period; the collector picks it up with its next heartbeat and sends the scans.
    const queued = await send(admin, 'post', '/api/v1/biometric/recovery').send({
      deviceId: gate.id,
      fromAt: '2026-11-05T00:00:00+05:30',
      toAt: '2026-11-06T00:00:00+05:30',
    });
    expect(queued.status).toBe(201);
    const job = (await beat()).body.data.recoveryRequests[0];
    await machine(`recovery/${job.id}/start`, {});
    await upload([rec(10, '101', '2026-11-05 09:02:00'), rec(11, '101', '2026-11-05 17:35:00')], 'recovered-1');
    await machine(`recovery/${job.id}/finish`, { status: 'DONE', result: { scanned: 2, sent: 2 } });

    expect((await dayOf(c.report, '2026-11-05')).statusCode).toBe('PRESENT');
    await runChecks();
    expect(await OperationalAlert.count({ where: { alertType: 'COLLECTOR_OFFLINE', status: 'OPEN' } })).toBe(0);
  });
});

describe('manual versus recovered, requests and locks (rows 97, 100, 108, 123, 193)', () => {
  it('a hand correction wins over a late device punch; a request cannot change a locked month', async () => {
    // HR corrects a day by hand; a recovered device punch for that day arrives later.
    await send(admin, 'put', '/api/v1/attendance/day/punches').send({
      entityId: Number(oes.id),
      employeeId: Number(c.report.employee.id),
      date: '2026-11-04',
      punches: [
        { time: '09:00', type: 'IN' },
        { time: '17:30', type: 'OUT' },
      ],
      reason: 'Device was down',
    });
    const late = await upload([rec(20, '101', '2026-11-04 18:10:00')], 'late-1');
    expect(late.body.data.results[0].result).toBe('CONFLICT');
    const corrected = await dayOf(c.report, '2026-11-04');
    expect(corrected).toMatchObject({ hasManualOverride: true, needsReview: true });
    expect(corrected.effectiveOutAt.toISOString()).toBe('2026-11-04T12:00:00.000Z'); // 17:30 local kept

    // October is locked; an approved regularization for October is refused when applied, never applied silently.
    await AttendanceMonthLock.create({
      entityId: oes.id,
      periodMonth: '2026-10',
      status: 'LOCKED',
      unresolvedCount: 0,
    });
    const me = await signIn(app, { user: c.report.user });
    const manager = await signIn(app, { user: c.manager.user });
    const type = await RequestType.findOne({ where: { code: 'REGULARIZATION' } });
    const asked = (
      await send(me, 'post', '/api/v1/hr-requests').send({
        entityId: Number(oes.id),
        requestTypeId: Number(type.id),
        fromDate: '2026-10-15',
        details: { inTime: '09:00', outTime: '17:30' },
        reason: 'Forgot to punch',
      })
    ).body.data;
    const decided = await send(manager, 'post', `/api/v1/hr-requests/${asked.id}/decide`).send({ decision: 'APPROVE' });
    expect(decided.body.data).toMatchObject({ status: 'APPROVED', applied: false });
    expect(decided.body.data.history.at(-1).action).toBe('APPLY_FAILED');
    expect(await AttendancePunch.count({ where: { attendanceDate: '2026-10-15' } })).toBe(0);

    // Scope: the employee cannot read anyone else's attendance or request.
    expect((await me.agent.get(`/api/v1/hr-requests/${asked.id}`)).status).toBe(200);
    await send(admin, 'put', `/api/v1/employees/${c.indirect.employee.id}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });
    const other = await signIn(app, { user: c.indirect.user });
    expect((await other.agent.get(`/api/v1/hr-requests/${asked.id}`)).status).toBe(404);
  });
});
