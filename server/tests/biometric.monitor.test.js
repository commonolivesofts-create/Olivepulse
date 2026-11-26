import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { BiometricCollector, BiometricRecoveryRequest, Entity } from '../src/database/models/index.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 9C — heartbeat, health, recovery queue, settings, sync history and report (rows 65–69, 78, 83, 180, 189). */
const app = buildApp();
let c;
let admin;
let oes;
let key;
let gate;

const machine = (path, body, auth = key) =>
  request(app).post(`/api/v1/collector/v1/${path}`).set('Authorization', `Bearer ${auth}`).send(body);
const beat = (devices = [], extra = {}) =>
  machine('heartbeat', { version: '1.0.0', uptimeSeconds: 120, queue: { pending: 0, failed: 0 }, devices, ...extra });
const health = () => admin.agent.get(`/api/v1/biometric/health?entityId=${oes.id}`);

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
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
});

describe('heartbeat and health (rows 65–69)', () => {
  it('a collector that never called in is NEVER; after a heartbeat it is ONLINE with its device CONNECTED', async () => {
    let res = await health();
    expect(res.body.data.collectors[0]).toMatchObject({ state: 'NEVER' });
    expect(res.body.data.devices[0]).toMatchObject({ state: 'UNKNOWN' }); // collector unknown ≠ device down

    const answer = await beat([
      { deviceCode: 'OES-GATE', connected: true, retainedCount: 1200, clockOffsetSeconds: 400 },
    ]);
    expect(answer.status).toBe(200);
    expect(answer.body.data.devices[0]).toMatchObject({ deviceCode: 'OES-GATE', port: 4370 });
    expect(answer.body.data.settings).toMatchObject({ repeatMinutes: 2, maxRecords: 100 });

    res = await health();
    expect(res.body.data.collectors[0]).toMatchObject({ state: 'ONLINE', version: '1.0.0' });
    expect(res.body.data.devices[0]).toMatchObject({ state: 'CONNECTED', retainedCount: 1200 });
    expect(res.body.data.devices[0].warnings.join(' ')).toMatch(/clock is 7 minute/);
  });

  it('a device the collector cannot reach is DISCONNECTED with the error; an old heartbeat means OFFLINE', async () => {
    await beat([{ deviceCode: 'OES-GATE', connected: false, error: 'Timed out' }]);
    let res = await health();
    expect(res.body.data.devices[0]).toMatchObject({ state: 'DISCONNECTED', lastError: 'Timed out' });

    await BiometricCollector.update({ lastHeartbeatAt: new Date(Date.now() - 10 * 60000) }, { where: {} });
    res = await health();
    expect(res.body.data.collectors[0].state).toBe('OFFLINE');
    expect(res.body.data.devices[0].state).toBe('UNKNOWN');
  });
});

describe('recovery queue (rows 81, 83)', () => {
  it('HR queues a re-read; the collector gets it with its heartbeat, starts and finishes it', async () => {
    const queued = await send(admin, 'post', '/api/v1/biometric/recovery').send({
      deviceId: gate.id,
      fromAt: '2026-10-25T00:00:00+05:30', // before go-live: starts at go-live
      toAt: '2026-11-05T00:00:00+05:30',
    });
    expect(queued.status).toBe(201);
    expect(queued.body.data.fromAt).toBe('2026-10-31T18:30:00.000Z');

    const answer = await beat();
    const job = answer.body.data.recoveryRequests[0];
    expect(job).toMatchObject({ deviceCode: 'OES-GATE' });
    expect((await machine(`recovery/${job.id}/start`, {})).body.data.status).toBe('IN_PROGRESS');
    expect(
      (await machine(`recovery/${job.id}/finish`, { status: 'DONE', result: { scanned: 40, sent: 3 } })).status,
    ).toBe(200);
    expect(await BiometricRecoveryRequest.findByPk(job.id)).toMatchObject({ status: 'DONE' });
    expect((await beat()).body.data.recoveryRequests).toEqual([]);
  });

  it('refuses a period before go-live and more than 31 days', async () => {
    const before = await send(admin, 'post', '/api/v1/biometric/recovery').send({
      deviceId: gate.id,
      fromAt: '2026-09-01T00:00:00+05:30',
      toAt: '2026-09-02T00:00:00+05:30',
    });
    expect(before.body.error.code).toBe('BEFORE_GO_LIVE');
    const long = await send(admin, 'post', '/api/v1/biometric/recovery').send({
      deviceId: gate.id,
      fromAt: '2026-11-01T00:00:00+05:30',
      toAt: '2026-12-15T00:00:00+05:30',
    });
    expect(long.status).toBe(400);
  });

  it('another collector cannot touch the request', async () => {
    const other = await send(admin, 'post', '/api/v1/biometric/collectors').send({
      code: 'osp-pc',
      machineLabel: 'Other PC',
    });
    const queued = await send(admin, 'post', '/api/v1/biometric/recovery').send({
      deviceId: gate.id,
      fromAt: '2026-11-02T00:00:00+05:30',
      toAt: '2026-11-03T00:00:00+05:30',
    });
    expect((await machine(`recovery/${queued.body.data.id}/start`, {}, other.body.data.key)).status).toBe(404);
  });
});

describe('settings, history and report (rows 78, 180, 189)', () => {
  it('changes the repeat window; lists batches; reports scans per device and day', async () => {
    expect(
      (await send(admin, 'put', '/api/v1/biometric/settings').send({ repeatMinutes: 5 })).body.data.repeatMinutes,
    ).toBe(5);
    expect((await beat()).body.data.settings.repeatMinutes).toBe(5);

    await machine('punches', {
      batchKey: 'b1',
      records: [
        { observationKey: 'o1', deviceCode: 'OES-GATE', deviceUserId: '999', deviceTime: '2026-11-02 09:00:00' },
      ],
    });
    const batches = await admin.agent.get(`/api/v1/biometric/batches?entityId=${oes.id}&from=2020-01-01&to=2099-12-31`);
    expect(batches.body.data[0]).toMatchObject({ batchKey: 'b1', records: 1, unmapped: 1 });
    const report = await admin.agent.get(
      `/api/v1/biometric/reports/sync?entityId=${oes.id}&from=2026-11-01&to=2026-11-30`,
    );
    expect(report.body.data.rows).toEqual([
      {
        device: 'OES-GATE',
        date: '2026-11-02',
        received: 1,
        used: 0,
        unmapped: 1,
        repeats: 0,
        conflicts: 0,
        beforeGoLive: 0,
      },
    ]);
  });
});
