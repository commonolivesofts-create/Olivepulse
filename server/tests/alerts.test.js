import { beforeEach, describe, expect, it } from 'vitest';
import {
  BiometricCollector,
  Entity,
  Notification,
  OperationalAlert,
  PayrollSetting,
  RequestType,
} from '../src/database/models/index.js';
import { runChecks } from '../src/modules/alerts/alerts.service.js';
import { addDays, localDate } from '../src/utils/workTime.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 13B — operational alerts: one open alert per problem, resolved when gone, configurable (row 191). */
const app = buildApp();
const today = () => localDate(new Date(), 'Asia/Kolkata');
let c;
let admin;
let oes;

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
});

describe('collector alerts (row 191)', () => {
  it('opens once when a collector goes quiet, notifies once, refreshes, and resolves when it is back', async () => {
    const collector = await BiometricCollector.create({
      code: 'PC1',
      machineLabel: 'Office PC',
      credentialHash: 'a'.repeat(64),
      credentialHint: 'abcd',
      credentialRotatedAt: new Date(),
      status: 'ACTIVE',
      lastHeartbeatAt: new Date(Date.now() - 30 * 60000),
      heartbeatJson: { queue: { failed: 3 } },
    });
    expect(await runChecks()).toMatchObject({ opened: 2 }); // offline + failed uploads
    expect(await runChecks()).toMatchObject({ opened: 0, stillOpen: 2 });
    expect(
      await Notification.count({ where: { recipientUserId: c.admin.user.id, eventCode: 'OPERATIONAL_ALERT' } }),
    ).toBe(2);

    const list = (await admin.agent.get('/api/v1/alerts')).body.data;
    expect(list.map((a) => a.type).sort()).toEqual(['COLLECTOR_OFFLINE', 'UPLOAD_FAILED']);
    const ack = await send(admin, 'post', `/api/v1/alerts/${list[0].id}/acknowledge`);
    expect(ack.body.data.acknowledgedBy).toBeTruthy();
    expect((await send(admin, 'post', `/api/v1/alerts/${list[0].id}/acknowledge`)).status).toBe(409);

    // The threshold is a setting: 60 minutes = not offline yet.
    await send(admin, 'put', '/api/v1/alerts/settings').send({ collectorOfflineMinutes: 60 });
    await collector.update({ heartbeatJson: { queue: { failed: 0 } } });
    expect(await runChecks()).toMatchObject({ opened: 0, resolved: 2 });
    expect(await OperationalAlert.count({ where: { status: 'OPEN' } })).toBe(0);
    const closed = (await admin.agent.get('/api/v1/alerts?status=RESOLVED')).body.data;
    expect(closed).toHaveLength(2);

    // It can open again later as a new alert (history kept).
    await collector.update({ lastHeartbeatAt: new Date(Date.now() - 90 * 60000) });
    expect((await runChecks()).opened).toBe(1);
    expect(await OperationalAlert.count()).toBe(3);
  });
});

describe('backlog and payroll alerts (row 191)', () => {
  it('flags a request backlog and last month not locked after the cut-off day', async () => {
    for (const p of [c.manager, c.report]) {
      await send(admin, 'put', `/api/v1/employees/${p.employee.id}/module-access`).send({
        tasksEnabled: true,
        hrmsEnabled: true,
      });
      await send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
        entityId: Number(oes.id),
        isPrimary: true,
        effectiveFrom: '2026-01-01',
      });
    }
    const me = await signIn(app, { user: c.report.user });
    const type = await RequestType.findOne({ where: { code: 'OVERTIME' } });
    for (const d of [-1, -2]) {
      await send(me, 'post', '/api/v1/hr-requests').send({
        entityId: Number(oes.id),
        requestTypeId: Number(type.id),
        fromDate: addDays(today(), d),
        details: { minutes: 30 },
        reason: 'Late work',
      });
    }
    await send(admin, 'put', '/api/v1/alerts/settings').send({ backlogDays: 1, backlogCount: 2 });
    expect((await runChecks()).opened).toBe(0); // not old enough yet
    await OperationalAlert.sequelize.query('UPDATE hr_requests SET created_at = :at', {
      replacements: { at: new Date(Date.now() - 2 * 86400000) },
    });

    await PayrollSetting.create({
      entityId: oes.id,
      periodStartDay: 1,
      attendanceCutoffDay: 1,
      paymentDay: null,
      divisorMethod: 'CALENDAR_DAYS',
      rounding: 'NONE',
      effectiveFrom: '2026-01-01',
    });
    const result = await runChecks();
    const types = (await OperationalAlert.findAll({ where: { status: 'OPEN' } })).map((a) => a.alertType).sort();
    expect(types).toContain('APPROVAL_BACKLOG');
    if (Number(today().slice(8, 10)) > 1) expect(types).toContain('ATTENDANCE_NOT_LOCKED');
    expect(result.opened).toBe(types.length);

    // Managers without the permission cannot see the Alerts page.
    const manager = await signIn(app, { user: c.manager.user });
    expect((await manager.agent.get('/api/v1/alerts')).status).toBe(403);
  });
});
