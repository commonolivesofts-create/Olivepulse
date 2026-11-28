import { Op } from 'sequelize';
import {
  sequelize,
  BiometricCollector,
  BiometricDevice,
  BiometricRawPunch,
  BiometricRecoveryRequest,
  BiometricUploadBatch,
  Employee,
  SystemSetting,
  User,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { AppError } from '../../utils/AppError.js';
import { addDays, daysBetween, localDate, zonedToUtc } from '../../utils/workTime.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';
import { deviceIdsForEntity, requireDeviceAccess } from './deviceEntities.js';
import { REPEAT_SETTING, repeatMinutes } from './biometricIntake.service.js';

/**
 * Biometric monitoring (spreadsheet rows 65–69, 78, 80–83, 180, 189): heartbeats from collectors, device and
 * collector health with warnings, the queue of recovery reads (picked up by the collector — the server never
 * connects to a device), the sync history, the settings and the sync report.
 */

const MINUTE = 60000;
/** A collector is online when it was heard from within this time (its heartbeat comes every minute). */
export const ONLINE_MINUTES = 3;
/** A device counts as connected when its collector confirmed the connection within this time (row 65). */
const DEVICE_STALE_MINUTES = 15;
/** Clock difference that is worth a warning (row 67). */
const CLOCK_WARNING_SECONDS = 120;
const MAX_RECOVERY_DAYS = 31;
const UPLOAD = { batchSeconds: 60, maxWaitSeconds: 120, maxRecords: 100 };

/* ---------------- Collector side ---------------- */

/**
 * Heartbeat (row 69): the collector's own state and what it knows about its devices. Answers with the queued
 * recovery reads for its devices and the upload settings. Carries no attendance records.
 */
export async function heartbeat(collector, body) {
  const now = new Date();
  const devices = await BiometricDevice.findAll({ where: { collectorId: collector.id } });
  const byCode = new Map(devices.map((d) => [d.code, d]));
  await sequelize.transaction(async (transaction) => {
    await collector.update(
      {
        lastHeartbeatAt: now,
        heartbeatJson: {
          version: body.version,
          uptimeSeconds: body.uptimeSeconds,
          queue: body.queue,
          lastUploadAt: body.lastUploadAt ?? null,
          recovering: body.recovering ?? false,
          errorCount: body.errorCount ?? 0,
        },
      },
      { transaction },
    );
    for (const report of body.devices ?? []) {
      const device = byCode.get(report.deviceCode.toUpperCase());
      if (!device) continue;
      await device.update(
        {
          // Only a confirmed connection moves "last connected" (row 65: online only when recently verified).
          ...(report.connected
            ? { lastConnectedAt: now, lastError: null }
            : { lastError: report.error ?? 'Not reachable.' }),
          ...(report.retainedCount != null ? { retainedCount: report.retainedCount } : {}),
          ...(report.clockOffsetSeconds != null
            ? { clockOffsetSeconds: report.clockOffsetSeconds, clockCheckedAt: now }
            : {}),
        },
        { transaction },
      );
    }
  });
  const queued = await BiometricRecoveryRequest.findAll({
    where: { status: 'QUEUED', deviceId: devices.map((d) => d.id) },
    order: [['id', 'ASC']],
    limit: 10,
  });
  const codeOf = new Map(devices.map((d) => [Number(d.id), d.code]));
  return {
    serverTime: now,
    settings: { ...UPLOAD, repeatMinutes: await repeatMinutes() },
    devices: devices
      .filter((d) => d.status === 'ACTIVE')
      .map((d) => ({ deviceCode: d.code, ipAddress: d.ipAddress, port: d.port, goLiveAt: d.goLiveAt })),
    recoveryRequests: queued.map((r) => ({
      id: Number(r.id),
      deviceCode: codeOf.get(Number(r.deviceId)),
      fromAt: r.fromAt,
      toAt: r.toAt,
    })),
  };
}

async function collectorRequest(collector, id) {
  const request = await BiometricRecoveryRequest.findByPk(id, {
    include: [{ model: BiometricDevice, as: 'device', attributes: ['collectorId'] }],
  });
  if (!request || Number(request.device.collectorId) !== Number(collector.id)) {
    throw new AppError(404, 'NOT_FOUND', 'Recovery request not found.');
  }
  return request;
}

/** The collector starts a queued recovery read (row 83). */
export async function startRecovery(collector, id) {
  const request = await collectorRequest(collector, id);
  if (request.status !== 'QUEUED') throw new AppError(409, 'WRONG_STATE', 'This request is not waiting any more.');
  await request.update({ status: 'IN_PROGRESS', pickedAt: new Date() });
  return { id: Number(request.id), status: request.status };
}

/** The collector reports how a recovery read went (row 81: counts recovered / skipped / failed). */
export async function finishRecovery(collector, id, { status, result }) {
  const request = await collectorRequest(collector, id);
  if (!['QUEUED', 'IN_PROGRESS'].includes(request.status)) {
    throw new AppError(409, 'WRONG_STATE', 'This request is already finished.');
  }
  await request.update({ status, finishedAt: new Date(), resultJson: result ?? null });
  return { id: Number(request.id), status };
}

/* ---------------- Health (rows 65, 66, 67, 68) ---------------- */

export async function getHealth(auth, { entityId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const now = Date.now();
  const devices = await BiometricDevice.findAll({
    where: { id: await deviceIdsForEntity(entity.id) },
    include: [{ model: BiometricCollector, as: 'collector' }],
    order: [['code', 'ASC']],
  });
  const since = new Date(now - 7 * 24 * 60 * MINUTE);
  const counts = devices.length
    ? await BiometricRawPunch.findAll({
        attributes: ['deviceId', 'result', [sequelize.fn('COUNT', sequelize.col('id')), 'n']],
        where: { deviceId: devices.map((d) => d.id), receivedAt: { [Op.gte]: since } },
        group: ['deviceId', 'result'],
        raw: true,
      })
    : [];
  const countOf = (deviceId, result) =>
    Number(counts.find((c) => Number(c.deviceId) === Number(deviceId) && c.result === result)?.n ?? 0);

  const collectors = new Map();
  for (const d of devices) collectors.set(Number(d.collector.id), d.collector);
  const collectorState = (c) => {
    if (c.status !== 'ACTIVE') return 'REVOKED';
    if (!c.lastHeartbeatAt) return 'NEVER';
    return now - c.lastHeartbeatAt.getTime() <= ONLINE_MINUTES * MINUTE ? 'ONLINE' : 'OFFLINE';
  };

  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    collectors: [...collectors.values()].map((c) => {
      const state = collectorState(c);
      const queue = c.heartbeatJson?.queue ?? null;
      const warnings = [];
      if (state === 'OFFLINE') warnings.push('Not heard from: is the collector PC on and connected?');
      if (state === 'NEVER') warnings.push('Has never connected: install and start the collector.');
      if (queue?.failed > 0) warnings.push(`${queue.failed} scan(s) could not be sent and are waiting on the PC.`);
      return {
        id: Number(c.id),
        code: c.code,
        machineLabel: c.machineLabel,
        state,
        lastHeartbeatAt: c.lastHeartbeatAt,
        version: c.heartbeatJson?.version ?? null,
        queue,
        lastUploadAt: c.heartbeatJson?.lastUploadAt ?? null,
        recovering: c.heartbeatJson?.recovering ?? false,
        warnings,
      };
    }),
    devices: devices.map((d) => {
      const collectorOnline = collectorState(d.collector) === 'ONLINE';
      // A collector outage does not mean the device is down (row 65): then its state is unknown.
      let state = 'UNKNOWN';
      if (collectorOnline) {
        state =
          d.lastConnectedAt && now - d.lastConnectedAt.getTime() <= DEVICE_STALE_MINUTES * MINUTE
            ? 'CONNECTED'
            : 'DISCONNECTED';
      }
      const warnings = [];
      if (state === 'DISCONNECTED') warnings.push(d.lastError ?? 'The collector cannot reach the device.');
      if (d.clockOffsetSeconds != null && Math.abs(d.clockOffsetSeconds) > CLOCK_WARNING_SECONDS) {
        warnings.push(
          `The device clock is ${Math.round(d.clockOffsetSeconds / 60)} minute(s) off: set the device time.`,
        );
      }
      if (!d.goLiveAt) warnings.push('No go-live set: its scans are not used.');
      const unmapped = countOf(d.id, 'UNMAPPED');
      if (unmapped > 0) warnings.push(`${unmapped} scan(s) in the last 7 days have no mapped employee.`);
      return {
        id: Number(d.id),
        code: d.code,
        name: d.name,
        collectorCode: d.collector.code,
        status: d.status,
        state,
        lastConnectedAt: d.lastConnectedAt,
        lastEventAt: d.lastEventAt,
        lastError: d.lastError,
        retainedCount: d.retainedCount,
        clockOffsetSeconds: d.clockOffsetSeconds,
        clockCheckedAt: d.clockCheckedAt,
        lastSevenDays: {
          used: countOf(d.id, 'MAPPED'),
          unmapped,
          repeats: countOf(d.id, 'REPEAT'),
          conflicts: countOf(d.id, 'CONFLICT'),
          beforeGoLive: countOf(d.id, 'BEFORE_GO_LIVE'),
        },
        warnings,
      };
    }),
  };
}

/* ---------------- Recovery requests (row 83) ---------------- */

const presentRecovery = (r) => ({
  id: Number(r.id),
  device: r.device ? { id: Number(r.device.id), code: r.device.code, name: r.device.name } : { id: Number(r.deviceId) },
  fromAt: r.fromAt,
  toAt: r.toAt,
  status: r.status,
  requestedBy: r.requestedBy?.employee?.displayName ?? (r.requestedByUserId ? null : 'Collector'),
  pickedAt: r.pickedAt,
  finishedAt: r.finishedAt,
  result: r.resultJson,
  createdAt: r.createdAt,
});

export async function requestRecovery(auth, { deviceId, fromAt, toAt }, req) {
  const device = await BiometricDevice.findByPk(deviceId);
  if (!device) throw new AppError(404, 'NOT_FOUND', 'Device not found.');
  await requireDeviceAccess(auth, device);
  if (toAt <= fromAt) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
      { field: 'toAt', message: 'The end must be after the start.' },
    ]);
  }
  if ((toAt - fromAt) / (24 * 60 * MINUTE) > MAX_RECOVERY_DAYS) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
      { field: 'toAt', message: `Ask for at most ${MAX_RECOVERY_DAYS} days at once.` },
    ]);
  }
  // Only go-live onwards is ever read (row 81).
  const start = device.goLiveAt && fromAt < device.goLiveAt ? device.goLiveAt : fromAt;
  if (!device.goLiveAt || toAt <= start) {
    throw new AppError(
      409,
      'BEFORE_GO_LIVE',
      'This period is before the go-live of the device; nothing would be used.',
    );
  }
  const row = await sequelize.transaction(async (transaction) => {
    const created = await BiometricRecoveryRequest.create(
      { deviceId: device.id, fromAt: start, toAt, status: 'QUEUED', requestedByUserId: auth.user.id },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'RECOVERY_REQUESTED',
        resourceType: 'biometric_device',
        resourceId: device.id,
        newValue: { device: device.code, fromAt: start, toAt },
      },
      transaction,
    );
    return created;
  });
  return presentRecovery(await BiometricRecoveryRequest.findByPk(row.id, { include: recoveryInclude() }));
}

const recoveryInclude = () => [
  { model: BiometricDevice, as: 'device', attributes: ['id', 'code', 'name', 'entityId'] },
  {
    model: User,
    as: 'requestedBy',
    attributes: ['id'],
    include: [{ model: Employee, as: 'employee', attributes: ['displayName'] }],
  },
];

export async function listRecovery(auth, { entityId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const rows = await BiometricRecoveryRequest.findAll({
    include: [
      {
        model: BiometricDevice,
        as: 'device',
        attributes: ['id', 'code', 'name'],
        where: { id: await deviceIdsForEntity(entity.id) },
      },
      {
        model: User,
        as: 'requestedBy',
        attributes: ['id'],
        include: [{ model: Employee, as: 'employee', attributes: ['displayName'] }],
      },
    ],
    order: [['id', 'DESC']],
    limit: 50,
  });
  return rows.map(presentRecovery);
}

/* ---------------- Sync history (row 78) ---------------- */

export async function listBatches(auth, { entityId, from, to, page, limit }) {
  const entity = await requireEntityAccess(auth, entityId);
  const collectorIds = (
    await BiometricDevice.findAll({ where: { id: await deviceIdsForEntity(entity.id) }, attributes: ['collectorId'] })
  ).map((d) => d.collectorId);
  const { rows, count } = await BiometricUploadBatch.findAndCountAll({
    where: {
      collectorId: [...new Set(collectorIds)],
      receivedAt: {
        [Op.between]: [
          zonedToUtc(from, '00:00', entity.timezone),
          zonedToUtc(addDays(to, 1), '00:00', entity.timezone),
        ],
      },
    },
    include: [{ model: BiometricCollector, as: 'collector', attributes: ['id', 'code'] }],
    order: [['receivedAt', 'DESC']],
    limit,
    offset: (page - 1) * limit,
  });
  return {
    items: rows.map((b) => ({
      id: Number(b.id),
      collector: b.collector.code,
      batchKey: b.batchKey,
      receivedAt: b.receivedAt,
      records: b.recordCount,
      accepted: b.accepted,
      duplicate: b.duplicate,
      invalid: b.invalid,
      unmapped: b.unmapped,
      skippedBeforeGoLive: b.skippedBeforeGoLive,
      failed: b.failed,
    })),
    meta: { page, limit, total: count },
  };
}

/* ---------------- Settings (row 189) ---------------- */

export async function getSettings() {
  return { repeatMinutes: await repeatMinutes(), ...UPLOAD };
}

export async function saveSettings({ repeatMinutes: minutes }, req) {
  const before = await repeatMinutes();
  if (before !== minutes) {
    await sequelize.transaction(async (transaction) => {
      await SystemSetting.upsert(
        { settingKey: REPEAT_SETTING, valueJson: minutes, changedByUserId: req.auth.user.id },
        { transaction },
      );
      await recordAudit(
        {
          ...auditContext(req),
          action: 'SETTING_CHANGED',
          resourceType: 'setting',
          resourceId: REPEAT_SETTING,
          oldValue: { repeatMinutes: before },
          newValue: { repeatMinutes: minutes },
        },
        transaction,
      );
    });
  }
  return getSettings();
}

/* ---------------- Sync report (row 180) ---------------- */

/** Per device and day: scans received and what became of them. From the raw register, never recalculated. */
export async function syncReport(auth, { entityId, from, to }) {
  const entity = await requireEntityAccess(auth, entityId);
  if (to < from || daysBetween(from, to) > 92) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
      { field: 'to', message: 'Choose up to 93 days.' },
    ]);
  }
  const devices = await BiometricDevice.findAll({ where: { id: await deviceIdsForEntity(entity.id) } });
  const raws = devices.length
    ? await BiometricRawPunch.findAll({
        attributes: ['deviceId', 'punchAt', 'result'],
        where: {
          deviceId: devices.map((d) => d.id),
          punchAt: {
            [Op.between]: [
              zonedToUtc(from, '00:00', entity.timezone),
              zonedToUtc(addDays(to, 1), '00:00', entity.timezone),
            ],
          },
        },
      })
    : [];
  const code = new Map(devices.map((d) => [Number(d.id), d.code]));
  const rows = new Map();
  for (const r of raws) {
    const date = localDate(r.punchAt, entity.timezone);
    const k = `${r.deviceId}|${date}`;
    const row = rows.get(k) ?? {
      device: code.get(Number(r.deviceId)),
      date,
      received: 0,
      used: 0,
      unmapped: 0,
      repeats: 0,
      conflicts: 0,
      beforeGoLive: 0,
    };
    row.received += 1;
    if (r.result === 'MAPPED') row.used += 1;
    if (r.result === 'UNMAPPED') row.unmapped += 1;
    if (r.result === 'REPEAT') row.repeats += 1;
    if (r.result === 'CONFLICT') row.conflicts += 1;
    if (r.result === 'BEFORE_GO_LIVE') row.beforeGoLive += 1;
    rows.set(k, row);
  }
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    from,
    to,
    rows: [...rows.values()].sort((a, b) =>
      a.date === b.date ? a.device.localeCompare(b.device) : a.date < b.date ? -1 : 1,
    ),
  };
}

export const SYNC_COLUMNS = [
  ['date', 'Date'],
  ['device', 'Device'],
  ['received', 'Scans received'],
  ['used', 'Used'],
  ['unmapped', 'Not mapped'],
  ['repeats', 'Repeats'],
  ['conflicts', 'Kept only'],
  ['beforeGoLive', 'Before go-live'],
];
