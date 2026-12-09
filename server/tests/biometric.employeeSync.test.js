import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { sequelize, Employee, EmployeeBiometricId, Entity } from '../src/database/models/index.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Employee data sync for the attendance collector: auth, scope, full + incremental sync, paging, heartbeat signal. */
const app = buildApp();
let c;
let admin;
let key;
let gate;

const pull = (query = {}, auth = key) =>
  request(app).get('/api/v1/collector/v1/employees').query(query).set('Authorization', `Bearer ${auth}`);
/** Changes newer than the 2-second settle window are held back, so tests move existing rows into the past. */
const age = async () => {
  await sequelize.query('UPDATE employees SET updated_at = NOW(3) - INTERVAL 1 MINUTE');
  await sequelize.query('UPDATE employee_biometric_ids SET updated_at = NOW(3) - INTERVAL 1 MINUTE');
};
const settle = () => new Promise((r) => setTimeout(r, 2100));

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  const oes = await Entity.findOne({ where: { code: 'OES' } });
  for (const p of [c.report, c.manager]) {
    await send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
  }
  const collector = await send(admin, 'post', '/api/v1/biometric/collectors').send({
    code: 'oes-pc',
    machineLabel: 'PC',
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
    })
  ).body.data;
  await send(admin, 'post', '/api/v1/biometric/mappings').send({
    deviceId: gate.id,
    employeeId: Number(c.report.employee.id),
    deviceUserId: '101',
    effectiveFrom: '2026-01-01',
  });
  await age();
});

describe('authentication and validation', () => {
  it('needs a valid collector key', async () => {
    expect((await pull({}, 'opc_wrongwrongwrongwrongwrong')).status).toBe(401);
    expect((await request(app).get('/api/v1/collector/v1/employees')).status).toBe(401);
  });
  it('rejects bad cursors, limits and unknown parameters', async () => {
    expect((await pull({ cursor: 'bad cursor!' })).status).toBe(400);
    const junk = await pull({ cursor: Buffer.from('nope').toString('base64url') });
    expect(junk.status).toBe(400);
    expect(junk.body.error.code).toBe('INVALID_CURSOR');
    expect((await pull({ limit: 0 })).status).toBe(400);
    expect((await pull({ limit: 501 })).status).toBe(400);
    expect((await pull({ extra: 1 })).status).toBe(400);
  });
});

describe('full and incremental sync', () => {
  it('sends only mapped employees with minimal fields, then only changes', async () => {
    const full = await pull();
    expect(full.status).toBe(200);
    expect(full.body.meta).toMatchObject({ fullSync: true, count: 1, hasMore: false });
    const [row] = full.body.data;
    expect(row).toMatchObject({
      employeeCode: c.report.employee.employeeCode,
      status: 'ACTIVE',
      action: 'UPSERT',
      devices: [{ deviceCode: 'OES-GATE', deviceUserId: '101', active: true, effectiveTo: null }],
    });
    expect(row).not.toHaveProperty('phone');

    // Nothing changed: empty page, same cursor (no duplicates).
    const none = await pull({ cursor: full.body.meta.nextCursor });
    expect(none.body.data).toEqual([]);
    expect(none.body.meta.nextCursor).toBe(full.body.meta.nextCursor);

    // Deactivation comes through as REMOVE.
    await Employee.update({ status: 'INACTIVE' }, { where: { id: c.report.employee.id } });
    await settle();
    const changed = await pull({ cursor: full.body.meta.nextCursor });
    expect(changed.body.meta.fullSync).toBe(false);
    expect(changed.body.data).toHaveLength(1);
    expect(changed.body.data[0]).toMatchObject({ status: 'INACTIVE', action: 'REMOVE' });
  });

  it('a newly mapped employee appears, and an ended mapping turns into REMOVE', async () => {
    const start = (await pull()).body.meta.nextCursor;
    await send(admin, 'post', '/api/v1/biometric/mappings').send({
      deviceId: gate.id,
      employeeId: Number(c.manager.employee.id),
      deviceUserId: '202',
      effectiveFrom: '2026-01-01',
    });
    await EmployeeBiometricId.update({ effectiveTo: '2026-02-01' }, { where: { deviceUserId: '101' } });
    await settle();
    const res = await pull({ cursor: start });
    const byCode = Object.fromEntries(res.body.data.map((r) => [r.employeeCode, r]));
    expect(byCode[c.manager.employee.employeeCode].action).toBe('UPSERT');
    expect(byCode[c.report.employee.employeeCode].action).toBe('REMOVE');
  });

  it('pages with a keyset cursor without repeats', async () => {
    await send(admin, 'post', '/api/v1/biometric/mappings').send({
      deviceId: gate.id,
      employeeId: Number(c.manager.employee.id),
      deviceUserId: '202',
      effectiveFrom: '2026-01-01',
    });
    await age();
    const p1 = await pull({ limit: 1 });
    expect(p1.body.meta.hasMore).toBe(true);
    const p2 = await pull({ limit: 1, cursor: p1.body.meta.nextCursor });
    expect(p2.body.meta.hasMore).toBe(false);
    expect(p2.body.data[0].employeeCode).not.toBe(p1.body.data[0].employeeCode);
  });
});

describe('heartbeat signal', () => {
  it('reports the latest change in scope, keeping the existing fields', async () => {
    const res = await request(app)
      .post('/api/v1/collector/v1/heartbeat')
      .set('Authorization', `Bearer ${key}`)
      .send({ version: '1.0.0', uptimeSeconds: 5, queue: { pending: 0, failed: 0 }, devices: [] });
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveProperty('serverTime');
    expect(res.body.data.employeeSync.scopeCount).toBe(1);
    expect(res.body.data.employeeSync.latestChangeAt).toMatch(/Z$/);
  });
});
