import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, BiometricCollector, Entity } from '../src/database/models/index.js';
import { hashToken } from '../src/services/token.service.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 9A — collectors, devices and employee device IDs (rows 32, 59, 60, 70, 85, 187). */
const app = buildApp();
let c;
let admin;
let oes;
let collector;

const addDevice = (body) =>
  send(admin, 'post', '/api/v1/biometric/devices').send({
    entityId: Number(oes.id),
    collectorId: collector.id,
    code: 'oes-gate',
    name: 'Main gate',
    model: 'eSSL K90 Pro',
    ipAddress: '192.168.1.201',
    goLiveAt: '2026-12-01T00:00:00+05:30',
    ...body,
  });
const map = (device, person, body) =>
  send(admin, 'post', '/api/v1/biometric/mappings').send({
    deviceId: device.id,
    employeeId: Number(person.employee.id),
    deviceUserId: '101',
    effectiveFrom: '2026-12-01',
    ...body,
  });

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  const res = await send(admin, 'post', '/api/v1/biometric/collectors').send({
    code: 'oes-pc',
    machineLabel: 'School office PC',
  });
  collector = { ...res.body.data.collector, key: res.body.data.key };
  for (const p of [c.report, c.manager]) {
    await send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
  }
});

describe('collectors (rows 60, 70, 187)', () => {
  it('shows the key once and stores only its hash; the audit never contains it', async () => {
    expect(collector.key).toMatch(/^opc_[A-Za-z0-9_-]{43}$/);
    const row = await BiometricCollector.findByPk(collector.id);
    expect(row.credentialHash).toBe(hashToken(collector.key));
    expect(row.credentialHint).toBe(collector.key.slice(-4));
    const list = await admin.agent.get('/api/v1/biometric/collectors');
    expect(JSON.stringify(list.body)).not.toContain(collector.key);
    const audits = await AuditLog.findAll({ where: { resourceType: 'biometric_collector' } });
    expect(JSON.stringify(audits.map((a) => a.toJSON()))).not.toContain(collector.key);
  });

  it('rotating replaces the key; revoking marks it revoked', async () => {
    const rotated = await send(admin, 'post', `/api/v1/biometric/collectors/${collector.id}/rotate-key`);
    expect(rotated.body.data.key).not.toBe(collector.key);
    expect((await BiometricCollector.findByPk(collector.id)).credentialHash).toBe(hashToken(rotated.body.data.key));
    const revoked = await send(admin, 'post', `/api/v1/biometric/collectors/${collector.id}/revoke`);
    expect(revoked.body.data.status).toBe('REVOKED');
  });
});

describe('devices (rows 59, 85)', () => {
  it('adds a device with a go-live instant; code and address are unique', async () => {
    const res = await addDevice();
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ code: 'OES-GATE', port: 4370, goLiveAt: '2026-11-30T18:30:00.000Z' });
    expect((await addDevice({ ipAddress: '192.168.1.202' })).status).toBe(409);
    expect((await addDevice({ code: 'other' })).body.error.details[0].field).toBe('ipAddress');
    const changed = await send(admin, 'patch', `/api/v1/biometric/devices/${res.body.data.id}`).send({
      goLiveAt: '2026-12-05T00:00:00+05:30',
    });
    expect(changed.status).toBe(200);
    expect(await AuditLog.count({ where: { action: 'DEVICE_GO_LIVE_CHANGED' } })).toBe(1);
  });

  it('is Admin-only by default', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    expect((await manager.agent.get(`/api/v1/biometric/devices?entityId=${oes.id}`)).status).toBe(403);
  });
});

describe('employee device IDs (row 32)', () => {
  it('one person per ID and one ID per person on a device at a time; IDs may repeat on other devices', async () => {
    const gate = (await addDevice()).body.data;
    const staff = (await addDevice({ code: 'oes-staff', ipAddress: '192.168.1.202' })).body.data;
    expect((await map(gate, c.report)).status).toBe(201);
    expect((await map(gate, c.manager)).body.error.code).toBe('MAPPING_OVERLAP'); // ID 101 taken on this device
    expect((await map(gate, c.report, { deviceUserId: '102' })).body.error.code).toBe('MAPPING_OVERLAP'); // second ID
    expect((await map(staff, c.manager)).status).toBe(201); // ID 101 again, other device
    expect((await map(gate, c.indirect, { deviceUserId: '103' })).body.error.code).toBe('NOT_IN_ENTITY');
  });

  it('ending a mapping frees the ID from the next day', async () => {
    const gate = (await addDevice()).body.data;
    const first = (await map(gate, c.report)).body.data;
    await send(admin, 'post', `/api/v1/biometric/mappings/${first.id}/end`).send({ effectiveTo: '2026-12-31' });
    expect((await map(gate, c.manager, { effectiveFrom: '2027-01-01' })).status).toBe(201);
    const list = await admin.agent.get(`/api/v1/biometric/mappings?entityId=${oes.id}&deviceId=${gate.id}`);
    expect(list.body.data).toHaveLength(2);
  });
});
