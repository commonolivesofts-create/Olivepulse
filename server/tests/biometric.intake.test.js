import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { AttendanceDay, AttendancePunch, BiometricRawPunch, Entity } from '../src/database/models/index.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 9B — collector intake, idempotency, go-live, unmapped, repeats, manual protection (rows 71–79, 85, 97). */
const app = buildApp();
let c;
let admin;
let oes;
let key;
let gate;

const upload = (records, batchKey = `b-${Date.now()}-${Math.random()}`, auth = key) =>
  request(app).post('/api/v1/collector/v1/punches').set('Authorization', `Bearer ${auth}`).send({ batchKey, records });
const rec = (n, deviceUserId, deviceTime, extra = {}) => ({
  observationKey: `obs-${n}`,
  deviceCode: 'OES-GATE',
  deviceUserId,
  deviceTime,
  ...extra,
});
const day = (date, person = c.report) =>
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
  }
  const collector = await send(admin, 'post', '/api/v1/biometric/collectors').send({
    code: 'oes-pc',
    machineLabel: 'Office PC',
  });
  key = collector.body.data.key;
  gate = (
    await send(admin, 'post', '/api/v1/biometric/devices').send({
      entityId: Number(oes.id),
      collectorId: collector.body.data.collector.id,
      code: 'oes-gate',
      name: 'Gate',
      model: 'eSSL K90',
      ipAddress: '192.168.1.201',
      goLiveAt: '2026-11-01T00:00:00+05:30',
    })
  ).body.data;
  await send(admin, 'post', '/api/v1/biometric/mappings').send({
    deviceId: gate.id,
    employeeId: Number(c.report.employee.id),
    deviceUserId: '101',
    effectiveFrom: '2026-01-01',
  });
});

describe('authentication (row 187)', () => {
  it('needs a valid, active collector key', async () => {
    expect((await upload([rec(1, '101', '2026-11-02 09:00:00')], 'b1', 'opc_wrongwrongwrongwrongwrong')).status).toBe(
      401,
    );
    expect((await request(app).post('/api/v1/collector/v1/punches').send({})).status).toBe(401);
  });
});

describe('intake (rows 71–77)', () => {
  it('turns mapped punches into attendance and recalculates the day', async () => {
    const res = await upload([rec(1, '101', '2026-11-02 09:20:00'), rec(2, '101', '2026-11-02 17:35:00')]);
    expect(res.status).toBe(200);
    expect(res.body.data.results.map((r) => [r.status, r.result])).toEqual([
      ['ACCEPTED', 'MAPPED'],
      ['ACCEPTED', 'MAPPED'],
    ]);
    expect(await AttendancePunch.count({ where: { source: 'BIOMETRIC' } })).toBe(2);
    expect(await day('2026-11-02')).toMatchObject({
      statusCode: 'PRESENT',
      lateMinutes: 20,
      lateApplicableMinutes: 20,
    });
    const raw = await BiometricRawPunch.findOne({ where: { observationKey: 'obs-1' } });
    expect(raw.deviceTime).toBe('2026-11-02 09:20:00'); // kept exactly as sent
    expect(raw.punchAt.toISOString()).toBe('2026-11-02T03:50:00.000Z');
  });

  it('a record sent again is stored once (retry, overlap)', async () => {
    await upload([rec(1, '101', '2026-11-02 09:00:00', { deviceEventKey: 'ev-1' })], 'b1');
    const again = await upload(
      [rec(1, '101', '2026-11-02 09:00:00'), rec(9, '101', '2026-11-02 09:00:00', { deviceEventKey: 'ev-1' })],
      'b2',
    );
    expect(again.body.data.results.map((r) => r.status)).toEqual(['ALREADY_STORED', 'ALREADY_STORED']);
    expect(await BiometricRawPunch.count()).toBe(1);
  });

  it('one bad record does not reject the others', async () => {
    const res = await upload([
      rec(1, '101', '2026-11-02 09:00:00'),
      rec(2, '101', '2026-13-40 99:00:00'),
      rec(3, '101', '2026-11-02 09:00:00', { deviceCode: 'UNKNOWN' }),
      rec(4, '101', '2099-01-01 09:00:00'),
    ]);
    expect(res.body.data.results.map((r) => r.status)).toEqual(['ACCEPTED', 'INVALID', 'INVALID', 'INVALID']);
    expect(res.body.data.totals).toMatchObject({ records: 4, accepted: 1, invalid: 3 });
  });
});

describe('matching (rows 75, 76, 85, 97)', () => {
  it('before go-live and unmapped punches are kept, then used when the mapping is added', async () => {
    const res = await upload([rec(1, '101', '2026-10-31 09:00:00'), rec(2, '202', '2026-11-03 09:05:00')]);
    expect(res.body.data.results.map((r) => r.result)).toEqual(['BEFORE_GO_LIVE', 'UNMAPPED']);
    expect(await AttendancePunch.count()).toBe(0);

    const mapped = await send(admin, 'post', '/api/v1/biometric/mappings').send({
      deviceId: gate.id,
      employeeId: Number(c.manager.employee.id),
      deviceUserId: '202',
      effectiveFrom: '2026-01-01',
    });
    expect(mapped.body.data.reprocessed.mapped).toBe(1);
    expect((await BiometricRawPunch.findOne({ where: { observationKey: 'obs-2' } })).result).toBe('MAPPED');
  });

  it('a second scan within 2 minutes is a repeat; a punch on a hand-corrected day only flags it', async () => {
    const res = await upload([rec(1, '101', '2026-11-02 09:00:00'), rec(2, '101', '2026-11-02 09:01:30')]);
    expect(res.body.data.results.map((r) => r.result)).toEqual(['MAPPED', 'REPEAT']);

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
    const late = await upload([rec(3, '101', '2026-11-04 18:10:00')]);
    expect(late.body.data.results[0].result).toBe('CONFLICT');
    const flagged = await day('2026-11-04');
    expect(flagged).toMatchObject({ needsReview: true, hasManualOverride: true });
    expect(flagged.reviewReason).toMatch(/device punch arrived after the manual correction/i);
    expect(flagged.effectiveOutAt.toISOString()).toBe('2026-11-04T12:00:00.000Z'); // the manual 17:30 stays
  });

  it('a night-shift punch after midnight goes to the shift start date', async () => {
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
      employeeId: Number(c.report.employee.id),
      shiftId: night.id,
      effectiveFrom: '2026-11-01',
    });
    await upload([rec(1, '101', '2026-11-02 21:55:00'), rec(2, '101', '2026-11-03 06:05:00')]);
    const punches = await AttendancePunch.findAll({ where: { source: 'BIOMETRIC' } });
    expect(punches.map((p) => p.attendanceDate)).toEqual(['2026-11-02', '2026-11-02']);
    expect((await day('2026-11-02')).statusCode).toBe('PRESENT');
  });
});

describe('raw register (rows 73, 84)', () => {
  it('lists the observations of an entity with their result', async () => {
    await upload([rec(1, '101', '2026-11-02 09:00:00'), rec(2, '999', '2026-11-02 09:00:00')]);
    const res = await admin.agent.get(
      `/api/v1/biometric/raw-punches?entityId=${oes.id}&from=2026-11-01&to=2026-11-30&result=UNMAPPED`,
    );
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({ deviceUserId: '999', result: 'UNMAPPED' });
  });
});
