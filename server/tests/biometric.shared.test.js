import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AttendancePunch,
  BiometricDevice,
  BiometricDeviceEntity,
  BiometricRawPunch,
  Entity,
} from '../src/database/models/index.js';
import { buildApp, createCompany, createPerson, resetData, send, signIn } from './helpers.js';

/**
 * Shared devices (blueprint table 61a): one physical device serving OES and OSPL. Matching picks the entity that
 * employs the person; a person in both entities goes by shift window, otherwise the punch is kept for review.
 */
const app = buildApp();
let c;
let admin;
let oes;
let ospl;
let key;
let gate;
let dualOspl;

const upload = (records, batchKey = `b-${Date.now()}-${Math.random()}`) =>
  request(app).post('/api/v1/collector/v1/punches').set('Authorization', `Bearer ${key}`).send({ batchKey, records });
const rec = (n, deviceUserId, deviceTime, extra = {}) => ({
  observationKey: `obs-${n}`,
  deviceCode: 'ESSL001',
  deviceUserId,
  deviceTime,
  ...extra,
});
const assign = (person, entity, effectiveFrom, extra = {}) =>
  send(admin, 'post', `/api/v1/employees/${person.employee.id}/entity-assignments`).send({
    entityId: Number(entity.id),
    effectiveFrom,
    ...extra,
  });
const mapUser = (person, deviceUserId, effectiveFrom = '2026-01-01') =>
  send(admin, 'post', '/api/v1/biometric/mappings').send({
    deviceId: gate.id,
    employeeId: Number(person.employee.id),
    deviceUserId,
    effectiveFrom,
  });
const punchOf = (observationKey) =>
  BiometricRawPunch.findOne({ where: { observationKey } }).then(async (raw) => ({
    raw,
    punch: raw?.attendancePunchId ? await AttendancePunch.findByPk(raw.attendancePunchId) : null,
  }));

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  ospl = await Entity.findOne({ where: { code: 'OSPL' } });
  const allDays = (off) => [1, 2, 3, 4, 5, 6, 7].map((d) => ({ weekdayIso: d, isWeekOff: off(d) }));
  // OES: day shift; OSPL: night shift. Punch windows of 60 minutes keep the two apart.
  await send(admin, 'post', '/api/v1/shifts').send({
    entityId: Number(oes.id),
    code: 'DAY',
    name: 'Day',
    startTime: '09:00',
    endTime: '17:30',
    breakMinutes: 30,
    minMinutes: 420,
    weekdays: allDays((d) => d === 7),
  });
  await send(admin, 'post', '/api/v1/shifts').send({
    entityId: Number(ospl.id),
    code: 'NIGHT',
    name: 'Night',
    startTime: '22:00',
    endTime: '06:00',
    isOvernight: true,
    minMinutes: 420,
    weekdays: allDays(() => false),
  });
  for (const e of [oes, ospl]) {
    await send(admin, 'post', '/api/v1/attendance-policies').send({
      entityId: Number(e.id),
      name: 'Standard',
      method: 'FIRST_LAST',
      graceInMinutes: 10,
      overnightWindowMinutes: 60,
      effectiveFrom: '2026-01-01',
    });
  }
  await assign(c.report, oes, '2026-01-01', { isPrimary: true }); // OES only
  await assign(c.manager, ospl, '2026-01-01', { isPrimary: true }); // OSPL only
  await assign(c.indirect, oes, '2026-01-01', { isPrimary: true }); // both
  dualOspl = (await assign(c.indirect, ospl, '2026-01-01')).body.data.assignments.find((a) => a.entity.code === 'OSPL');

  const collector = await send(admin, 'post', '/api/v1/biometric/collectors').send({
    code: 'OES-PC-01',
    machineLabel: 'Main office PC',
  });
  key = collector.body.data.key;
  gate = (
    await send(admin, 'post', '/api/v1/biometric/devices').send({
      entityId: Number(oes.id),
      collectorId: collector.body.data.collector.id,
      code: 'ESSL001',
      name: 'Main Office Biometric',
      model: 'eSSL',
      ipAddress: '192.168.1.201',
      port: 4370,
      goLiveAt: '2026-11-01T00:00:00+05:30',
    })
  ).body.data;
  const shared = await send(admin, 'put', `/api/v1/biometric/devices/${gate.id}/entities`).send({
    entityIds: [Number(ospl.id)],
  });
  expect(shared.status).toBe(200);
  expect(shared.body.data.entities.map((e) => [e.code, e.owner])).toEqual([
    ['OES', true],
    ['OSPL', false],
  ]);
  expect((await mapUser(c.report, '101')).status).toBe(201);
  expect((await mapUser(c.manager, '202')).status).toBe(201); // OSPL person on an OES-owned device
  expect((await mapUser(c.indirect, '303')).status).toBe(201);
});

describe('registration', () => {
  it('the device is registered once and listed for both entities', async () => {
    expect(await BiometricDevice.count()).toBe(1);
    expect(await BiometricDeviceEntity.count()).toBe(2);
    for (const e of [oes, ospl]) {
      const list = await admin.agent.get(`/api/v1/biometric/devices?entityId=${e.id}`);
      expect(list.body.data.map((d) => d.code)).toEqual(['ESSL001']);
    }
    const again = await send(admin, 'post', '/api/v1/biometric/devices').send({
      entityId: Number(ospl.id),
      collectorId: gate.collector.id,
      code: 'ESSL002',
      name: 'Duplicate',
      model: 'eSSL',
      ipAddress: '192.168.1.201',
      port: 4370,
    });
    expect(again.status).toBe(409);
  });

  it('the owner entity is always kept, and entities with another timezone are refused', async () => {
    const res = await send(admin, 'put', `/api/v1/biometric/devices/${gate.id}/entities`).send({ entityIds: [] });
    expect(res.body.data.entities.map((e) => e.code)).toEqual(['OES']);
    await ospl.update({ timezone: 'Asia/Dubai' });
    const refused = await send(admin, 'put', `/api/v1/biometric/devices/${gate.id}/entities`).send({
      entityIds: [Number(ospl.id)],
    });
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('TIMEZONE_MISMATCH');
  });

  it('refuses a mapping for someone in neither entity', async () => {
    const res = await mapUser(c.peerReport, '909');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOT_IN_ENTITY');
  });
});

describe('matching on a shared device', () => {
  it('each person gets attendance in their own entity; original device time is kept', async () => {
    const res = await upload([rec(1, '101', '2026-11-02 09:05:00'), rec(2, '202', '2026-11-02 22:05:00')]);
    expect(res.body.data.results.map((r) => [r.status, r.result])).toEqual([
      ['ACCEPTED', 'MAPPED'],
      ['ACCEPTED', 'MAPPED'],
    ]);
    const a = await punchOf('obs-1');
    const b = await punchOf('obs-2');
    expect(Number(a.punch.entityId)).toBe(Number(oes.id));
    expect(Number(b.punch.entityId)).toBe(Number(ospl.id));
    expect(b.raw.deviceTime).toBe('2026-11-02 22:05:00');
    expect(b.raw.punchAt.toISOString()).toBe('2026-11-02T16:35:00.000Z');
  });

  it('a duplicate submission is stored once and never creates attendance twice', async () => {
    await upload([rec(1, '202', '2026-11-02 22:05:00')], 'same');
    const again = await upload([rec(1, '202', '2026-11-02 22:05:00')], 'same');
    expect(again.body.data.results[0].status).toBe('ALREADY_STORED');
    expect(await BiometricRawPunch.count()).toBe(1);
    expect(await AttendancePunch.count({ where: { source: 'BIOMETRIC' } })).toBe(1);
  });

  it('a night-shift punch after midnight goes to the OSPL shift start date', async () => {
    await upload([rec(1, '202', '2026-11-02 21:55:00'), rec(2, '202', '2026-11-03 06:10:00')]);
    const punches = await AttendancePunch.findAll({ where: { source: 'BIOMETRIC' }, order: [['punchAt', 'ASC']] });
    expect(punches.map((p) => [p.attendanceDate, Number(p.entityId)])).toEqual([
      ['2026-11-02', Number(ospl.id)],
      ['2026-11-02', Number(ospl.id)],
    ]);
  });

  it('a person in both entities goes by the shift that fits, otherwise is kept for review', async () => {
    const res = await upload([
      rec(1, '303', '2026-11-02 09:10:00'), // OES day shift
      rec(2, '303', '2026-11-02 22:10:00'), // OSPL night shift
      rec(3, '303', '2026-11-03 06:20:00'), // OSPL night, after midnight
      rec(4, '303', '2026-11-02 19:30:00'), // fits neither
    ]);
    expect(res.body.data.results.map((r) => r.result)).toEqual(['MAPPED', 'MAPPED', 'MAPPED', 'CONFLICT']);
    expect(Number((await punchOf('obs-1')).punch.entityId)).toBe(Number(oes.id));
    expect((await punchOf('obs-2')).punch).toMatchObject({ attendanceDate: '2026-11-02' });
    expect(Number((await punchOf('obs-2')).punch.entityId)).toBe(Number(ospl.id));
    expect((await punchOf('obs-3')).punch).toMatchObject({ attendanceDate: '2026-11-02' });
    const review = await punchOf('obs-4');
    expect(review.punch).toBeNull();
    expect(review.raw.note).toMatch(/^Needs entity review:/);
    expect(await AttendancePunch.count({ where: { source: 'BIOMETRIC' } })).toBe(3);
  });

  it('a punch kept for entity review is used after the assignments are corrected and reprocessed', async () => {
    await upload([rec(1, '303', '2026-11-02 19:30:00')]);
    // HR corrects it: the OSPL assignment really ended on 1 November.
    const ended = await send(admin, 'post', `/api/v1/entity-assignments/${dualOspl.id}/end`).send({
      effectiveTo: '2026-11-01',
    });
    expect(ended.status).toBe(200);
    const re = await send(admin, 'post', '/api/v1/biometric/raw-punches/reprocess').send({ entityId: Number(oes.id) });
    expect(re.body.data.mapped).toBe(1);
    expect(Number((await punchOf('obs-1')).punch.entityId)).toBe(Number(oes.id));
  });

  it('an unmapped user is kept, visible to both entities, and used once mapped', async () => {
    const res = await upload([rec(1, '505', '2026-11-02 22:15:00')]);
    expect(res.body.data.results[0].result).toBe('UNMAPPED');
    for (const e of [oes, ospl]) {
      const list = await admin.agent.get(
        `/api/v1/biometric/raw-punches?entityId=${e.id}&from=2026-11-01&to=2026-11-30&result=UNMAPPED`,
      );
      expect(list.body.data.map((r) => r.deviceUserId)).toEqual(['505']);
    }
    await assign(c.peerReport, ospl, '2026-01-01', { isPrimary: true });
    const mapped = await mapUser(c.peerReport, '505');
    expect(mapped.body.data.reprocessed.mapped).toBe(1);
    expect(Number((await punchOf('obs-1')).punch.entityId)).toBe(Number(ospl.id));
  });

  it('historical punches follow the assignment valid on that date', async () => {
    await assign(c.peerReport, oes, '2026-01-01', { isPrimary: true, effectiveTo: '2026-11-05' });
    await assign(c.peerReport, ospl, '2026-11-06', { isPrimary: true });
    await mapUser(c.peerReport, '606');
    await upload([rec(1, '606', '2026-11-04 09:05:00'), rec(2, '606', '2026-11-09 22:05:00')]);
    expect(Number((await punchOf('obs-1')).punch.entityId)).toBe(Number(oes.id));
    expect(Number((await punchOf('obs-2')).punch.entityId)).toBe(Number(ospl.id));
  });
});

describe('raw punches: permission, entity isolation and dates', () => {
  const raw = (session, entity, from = '2026-11-01', to = '2026-11-30', extra = '') =>
    session.agent.get(`/api/v1/biometric/raw-punches?entityId=${entity.id}&from=${from}&to=${to}${extra}`);

  beforeEach(async () => {
    await upload([
      rec(1, '101', '2026-11-02 09:05:00'), // OES person
      rec(2, '202', '2026-11-02 22:05:00'), // OSPL person
      rec(3, '303', '2026-11-02 09:10:00'), // both → OES (day shift)
      rec(4, '303', '2026-11-02 22:10:00'), // both → OSPL (night shift)
      rec(5, '777', '2026-11-03 10:00:00'), // nobody
      rec(6, '101', '2026-11-20 09:05:00'), // OES person, later date
    ]);
  });

  it('needs biometric.view_raw: HR Admin may, Payroll Admin may not', async () => {
    const hr = await createPerson({ role: 'HR_ADMIN' });
    const payroll = await createPerson({ role: 'PAYROLL_ADMIN' });
    expect((await raw(await signIn(app, { user: hr.user }), oes)).status).toBe(200);
    expect((await raw(await signIn(app, { user: payroll.user }), oes)).status).toBe(403);
  });

  it('each entity sees only its own people; both entities see the unmapped punch', async () => {
    const keys = (res) => res.body.data.map((r) => `${r.deviceUserId}@${r.deviceTime.slice(11, 16)}`).sort();
    expect(keys(await raw(admin, oes))).toEqual(['101@09:05', '101@09:05', '303@09:10', '777@10:00']);
    expect(keys(await raw(admin, ospl))).toEqual(['202@22:05', '303@22:10', '777@10:00']);
    const first = (await raw(admin, oes, '2026-11-02', '2026-11-02', '&deviceUserId=101')).body.data[0];
    expect(first).toMatchObject({
      deviceTime: '2026-11-02 09:05:00',
      device: { code: 'ESSL001' },
      deviceUserId: '101',
      result: 'MAPPED',
      employee: { id: Number(c.report.employee.id) },
    });
    expect(first.receivedAt).toBeTruthy();
  });

  it('filters by date range and pages', async () => {
    const one = await raw(admin, oes, '2026-11-20', '2026-11-20');
    expect(one.body.data.map((r) => r.deviceTime)).toEqual(['2026-11-20 09:05:00']);
    const page = await raw(admin, oes, '2026-11-01', '2026-11-30', '&limit=2&page=2');
    expect(page.body.data).toHaveLength(2);
    expect(page.body.meta).toMatchObject({ page: 2, limit: 2, total: 4 });
  });

  it('mapped punches become attendance of the right entity', async () => {
    const dayOf = (person, entity, date) =>
      admin.agent.get(`/api/v1/attendance/day?entityId=${entity.id}&employeeId=${person.employee.id}&date=${date}`);
    const oesPunches = await AttendancePunch.count({ where: { entityId: oes.id, source: 'BIOMETRIC' } });
    const osplPunches = await AttendancePunch.count({ where: { entityId: ospl.id, source: 'BIOMETRIC' } });
    expect([oesPunches, osplPunches]).toEqual([3, 2]);
    expect((await dayOf(c.report, oes, '2026-11-02')).status).toBe(200);
  });
});
