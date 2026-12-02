import { Op } from 'sequelize';
import {
  sequelize,
  BiometricCollector,
  BiometricDevice,
  BiometricDeviceEntity,
  Employee,
  Entity,
  EmployeeBiometricId,
  EmployeeEntityAssignment,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { getEmployeeScope, isInScope } from '../../services/scope.service.js';
import { generateToken, hashToken } from '../../services/token.service.js';
import { AppError } from '../../utils/AppError.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';
import { deviceIdsForEntity, entitiesForDevice, requireDeviceAccess } from './deviceEntities.js';
import { localDate } from '../../utils/workTime.js';
/**
 * Biometric setup (spreadsheet rows 32, 59, 60, 70, 85, 187): collectors with their own revocable key, devices
 * with a go-live instant, and the dated mapping of device user IDs to employees.
 * A collector key is shown once when created or rotated; only its SHA-256 hash is stored, so it can never be read
 * back, and it is never written to a log or the audit trail.
 */

const END = '9999-12-31';
const conflict = (code, message, field) => new AppError(409, code, message, field ? [{ field, message }] : undefined);
const newKey = () => `opc_${generateToken()}`;

const presentCollector = (c) => ({
  id: Number(c.id),
  code: c.code,
  machineLabel: c.machineLabel,
  credentialHint: c.credentialHint,
  credentialRotatedAt: c.credentialRotatedAt,
  status: c.status,
  lastHeartbeatAt: c.lastHeartbeatAt,
  heartbeat: c.heartbeatJson,
  deviceCount: c.devices ? c.devices.length : undefined,
});

export async function listCollectors() {
  const rows = await BiometricCollector.findAll({
    include: [{ model: BiometricDevice, as: 'devices', attributes: ['id'] }],
    order: [['code', 'ASC']],
  });
  return rows.map(presentCollector);
}

async function findCollector(id, transaction) {
  const row = await BiometricCollector.findByPk(id, {
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  });
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Collector not found.');
  return row;
}

/** Creates a collector; returns its key once. */
export async function createCollector(auth, { code, machineLabel }, req) {
  if (await BiometricCollector.findOne({ where: { code } })) {
    throw conflict('CONFLICT', 'Another collector already uses this code.', 'code');
  }
  const key = newKey();
  const row = await sequelize.transaction(async (transaction) => {
    const created = await BiometricCollector.create(
      {
        code,
        machineLabel,
        credentialHash: hashToken(key),
        credentialHint: key.slice(-4),
        credentialRotatedAt: new Date(),
        status: 'ACTIVE',
        createdByUserId: auth.user.id,
      },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'COLLECTOR_CREATED',
        resourceType: 'biometric_collector',
        resourceId: created.id,
        newValue: { code, machineLabel },
      },
      transaction,
    );
    return created;
  });
  return { collector: presentCollector(row), key };
}

/** A new key; the old one stops working at once. Also re-activates a revoked collector. */
export async function rotateCollectorKey(auth, id, req) {
  const key = newKey();
  const row = await sequelize.transaction(async (transaction) => {
    const collector = await findCollector(id, transaction);
    await collector.update(
      {
        credentialHash: hashToken(key),
        credentialHint: key.slice(-4),
        credentialRotatedAt: new Date(),
        status: 'ACTIVE',
      },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'COLLECTOR_KEY_ROTATED',
        resourceType: 'biometric_collector',
        resourceId: collector.id,
        newValue: { code: collector.code },
      },
      transaction,
    );
    return collector;
  });
  return { collector: presentCollector(row), key };
}

/** Revokes the key: the collector can no longer send anything until a new key is made. */
export async function revokeCollector(auth, id, req) {
  const row = await sequelize.transaction(async (transaction) => {
    const collector = await findCollector(id, transaction);
    if (collector.status === 'REVOKED') return collector;
    await collector.update({ status: 'REVOKED' }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'COLLECTOR_REVOKED',
        resourceType: 'biometric_collector',
        resourceId: collector.id,
        newValue: { code: collector.code },
      },
      transaction,
    );
    return collector;
  });
  return presentCollector(row);
}

export async function updateCollector(auth, id, { machineLabel }, req) {
  const row = await sequelize.transaction(async (transaction) => {
    const collector = await findCollector(id, transaction);
    const before = collector.machineLabel;
    await collector.update({ machineLabel }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'COLLECTOR_UPDATED',
        resourceType: 'biometric_collector',
        resourceId: collector.id,
        oldValue: { machineLabel: before },
        newValue: { machineLabel },
      },
      transaction,
    );
    return collector;
  });
  return presentCollector(row);
}

/* ---------------- Devices ---------------- */

const DEVICE_FIELDS = [
  'code',
  'name',
  'model',
  'serialNo',
  'ipAddress',
  'port',
  'locationLabel',
  'goLiveAt',
  'status',
  'collectorId',
];
const presentDevice = (d) => ({
  id: Number(d.id),
  entityId: Number(d.entityId),
  // Every entity the device serves (owner first); more than one = a shared device.
  entities: (d.entityLinks ?? [])
    .filter((l) => l.entity)
    .map((l) => ({
      id: Number(l.entity.id),
      code: l.entity.code,
      name: l.entity.name,
      owner: Number(l.entity.id) === Number(d.entityId),
    }))
    .sort((a, b) => Number(b.owner) - Number(a.owner)),
  collector: d.collector ? { id: Number(d.collector.id), code: d.collector.code, status: d.collector.status } : null,
  code: d.code,
  name: d.name,
  model: d.model,
  serialNo: d.serialNo,
  ipAddress: d.ipAddress,
  port: d.port,
  locationLabel: d.locationLabel,
  goLiveAt: d.goLiveAt,
  status: d.status,
  lastConnectedAt: d.lastConnectedAt,
  lastEventAt: d.lastEventAt,
  lastError: d.lastError,
  retainedCount: d.retainedCount,
  clockOffsetSeconds: d.clockOffsetSeconds,
  clockCheckedAt: d.clockCheckedAt,
});
const deviceSnapshot = (d) =>
  Object.fromEntries(DEVICE_FIELDS.map((f) => [f, d[f] instanceof Date ? d[f].toISOString() : (d[f] ?? null)]));
const collectorInclude = () => [
  { model: BiometricCollector, as: 'collector', attributes: ['id', 'code', 'status'] },
  {
    model: BiometricDeviceEntity,
    as: 'entityLinks',
    attributes: ['id', 'entityId'],
    include: [{ model: Entity, as: 'entity', attributes: ['id', 'code', 'name'] }],
  },
];

/** The devices that serve an entity: its own and the shared ones. */
export async function listDevices(auth, { entityId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const rows = await BiometricDevice.findAll({
    where: { id: await deviceIdsForEntity(entity.id) },
    include: collectorInclude(),
    order: [['code', 'ASC']],
  });
  return rows.map(presentDevice);
}

/**
 * A device the user may work with. `owner: true` (device settings, sharing) needs access to the owner entity;
 * otherwise access to any entity the device serves is enough (employee mappings).
 */
async function findDevice(auth, id, transaction, { owner = false } = {}) {
  const row = await BiometricDevice.findByPk(id, {
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  });
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Device not found.');
  if (owner) await requireEntityAccess(auth, row.entityId);
  else await requireDeviceAccess(auth, row, transaction);
  return row;
}

async function checkDevice(values, exceptId, transaction) {
  const others = { ...(exceptId ? { id: { [Op.ne]: exceptId } } : {}) };
  if (await BiometricDevice.findOne({ where: { code: values.code, ...others }, transaction })) {
    throw conflict('CONFLICT', 'Another device already uses this code.', 'code');
  }
  if (
    await BiometricDevice.findOne({ where: { ipAddress: values.ipAddress, port: values.port, ...others }, transaction })
  ) {
    throw conflict('CONFLICT', 'Another device already has this address and port.', 'ipAddress');
  }
  const collector = await BiometricCollector.findByPk(values.collectorId, { transaction });
  if (!collector)
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
      { field: 'collectorId', message: 'Choose a collector.' },
    ]);
}

export async function createDevice(auth, body, req) {
  const entity = await requireEntityAccess(auth, body.entityId);
  const id = await sequelize.transaction(async (transaction) => {
    await checkDevice(body, null, transaction);
    const row = await BiometricDevice.create({ ...body, entityId: entity.id, status: 'ACTIVE' }, { transaction });
    await BiometricDeviceEntity.create(
      { deviceId: row.id, entityId: entity.id, createdByUserId: auth.user.id },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'DEVICE_CREATED',
        resourceType: 'biometric_device',
        resourceId: row.id,
        newValue: { entity: entity.code, ...deviceSnapshot(row) },
      },
      transaction,
    );
    return row.id;
  });
  return presentDevice(await BiometricDevice.findByPk(id, { include: collectorInclude() }));
}

export async function updateDevice(auth, id, changes, req) {
  await sequelize.transaction(async (transaction) => {
    const row = await findDevice(auth, id, transaction, { owner: true });
    const before = deviceSnapshot(row);
    await checkDevice({ ...before, ...changes }, row.id, transaction);
    await row.update(changes, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action:
          changes.goLiveAt !== undefined && String(changes.goLiveAt) !== String(before.goLiveAt)
            ? 'DEVICE_GO_LIVE_CHANGED'
            : 'DEVICE_UPDATED',
        resourceType: 'biometric_device',
        resourceId: row.id,
        oldValue: before,
        newValue: deviceSnapshot(row),
      },
      transaction,
    );
  });
  return presentDevice(await BiometricDevice.findByPk(id, { include: collectorInclude() }));
}

/**
 * Sets the entities a device serves (shared device). The owner entity is always kept. Every entity must use the
 * owner's timezone, because the device clock is read in one timezone. Removing an entity deletes no punches,
 * mappings or attendance; later punches of its people are kept for review.
 */
export async function setDeviceEntities(auth, id, { entityIds }, req) {
  await sequelize.transaction(async (transaction) => {
    const row = await findDevice(auth, id, transaction, { owner: true });
    const owner = await Entity.findByPk(row.entityId, { transaction });
    const wanted = [...new Set([Number(row.entityId), ...entityIds.map(Number)])];
    const current = (await BiometricDeviceEntity.findAll({ where: { deviceId: row.id }, transaction })).map((l) =>
      Number(l.entityId),
    );
    const added = wanted.filter((e) => !current.includes(e));
    const removed = current.filter((e) => !wanted.includes(e));
    for (const entityId of [...added, ...removed]) {
      const entity = await requireEntityAccess(auth, entityId);
      if (added.includes(entityId) && entity.timezone !== owner.timezone) {
        throw conflict(
          'TIMEZONE_MISMATCH',
          `${entity.code} uses ${entity.timezone} but the device reads time in ${owner.timezone}; a device can only be shared between entities with the same timezone.`,
          'entityIds',
        );
      }
    }
    if (!added.length && !removed.length) return;
    if (added.length) {
      await BiometricDeviceEntity.bulkCreate(
        added.map((entityId) => ({ deviceId: row.id, entityId, createdByUserId: auth.user.id })),
        { transaction },
      );
    }
    if (removed.length)
      await BiometricDeviceEntity.destroy({ where: { deviceId: row.id, entityId: removed }, transaction });
    const codes = async (ids) =>
      (await Entity.findAll({ where: { id: ids }, attributes: ['code'], transaction })).map((e) => e.code).sort();
    await recordAudit(
      {
        ...auditContext(req),
        action: 'DEVICE_ENTITIES_CHANGED',
        resourceType: 'biometric_device',
        resourceId: row.id,
        oldValue: { device: row.code, entities: await codes(current) },
        newValue: { device: row.code, entities: await codes(wanted) },
      },
      transaction,
    );
  });
  return presentDevice(await BiometricDevice.findByPk(id, { include: collectorInclude() }));
}

/* ---------------- Employee ↔ device user ID (row 32) ---------------- */

const presentMapping = (m) => ({
  id: Number(m.id),
  employee: m.employee
    ? { id: Number(m.employee.id), displayName: m.employee.displayName, employeeCode: m.employee.employeeCode }
    : { id: Number(m.employeeId) },
  device: m.device ? { id: Number(m.device.id), code: m.device.code, name: m.device.name } : { id: Number(m.deviceId) },
  deviceUserId: m.deviceUserId,
  effectiveFrom: m.effectiveFrom,
  effectiveTo: m.effectiveTo,
});
const mappingInclude = () => [
  { model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] },
  { model: BiometricDevice, as: 'device', attributes: ['id', 'code', 'name', 'entityId'] },
];


export async function listMappings(auth, { entityId, deviceId, employeeId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const scope = await getEmployeeScope(auth);

  // Show employees currently assigned to the selected HRMS entity.
  const asOf = localDate(new Date(), entity.timezone);

  const assignments = await EmployeeEntityAssignment.findAll({
    attributes: ['employeeId'],
    where: {
      entityId: entity.id,
      effectiveFrom: { [Op.lte]: asOf },
      [Op.or]: [
        { effectiveTo: null },
        { effectiveTo: { [Op.gte]: asOf } },
      ],
    },
    // Inactive people are not listed (2026-12-02: they appear only in the Employees module).
    include: [{ model: Employee, as: 'employee', attributes: [], where: { status: 'ACTIVE' } }],
    raw: true,
  });

  const entityEmployeeIds = [
    ...new Set(assignments.map((a) => Number(a.employeeId))),
  ];

  const allowedIds = scope.all
    ? entityEmployeeIds
    : entityEmployeeIds.filter((id) => scope.employeeIds.includes(id));

  if (employeeId && !allowedIds.includes(Number(employeeId))) {
    return [];
  }

  if (!allowedIds.length) return [];

  const rows = await EmployeeBiometricId.findAll({
    where: {
      employeeId: employeeId
        ? Number(employeeId)
        : { [Op.in]: allowedIds },
      ...(deviceId ? { deviceId } : {}),
    },
    include: [
      {
        model: Employee,
        as: 'employee',
        attributes: ['id', 'displayName', 'employeeCode'],
      },
      {
        model: BiometricDevice,
        as: 'device',
        attributes: ['id', 'code', 'name'],
        where: { id: await deviceIdsForEntity(entity.id) },
      },
    ],
    order: [
      ['deviceId', 'ASC'],
      ['deviceUserId', 'ASC'],
      ['effectiveFrom', 'DESC'],
    ],
  });

  return rows.map(presentMapping);
}


const overlaps = (row, from, to) => row.effectiveFrom <= (to ?? END) && from <= (row.effectiveTo ?? END);

/**
 * Maps a device user ID to an employee from a date. The same ID may be used on other devices; on one device an ID
 * means one person at a time, and a person has one ID per device at a time.
 */
export async function createMapping(auth, body, req) {
  const { deviceId, employeeId, deviceUserId, effectiveFrom, effectiveTo } = body;
  if (effectiveTo && effectiveTo < effectiveFrom) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
      { field: 'effectiveTo', message: 'The end date cannot be before the start date.' },
    ]);
  }
  const id = await sequelize.transaction(async (transaction) => {
    const device = await findDevice(auth, deviceId, transaction);
    const scope = await getEmployeeScope(auth);
    if (!isInScope(scope, employeeId)) throw new AppError(404, 'NOT_FOUND', 'Employee not found.');
    // Any entity the device serves (shared devices: the person may work for either).
    const served = await entitiesForDevice(device, transaction);
    const member = await EmployeeEntityAssignment.findOne({
      where: {
        employeeId,
        entityId: served.map((e) => e.id),
        effectiveFrom: { [Op.lte]: effectiveTo ?? effectiveFrom },
        [Op.or]: [{ effectiveTo: null }, { effectiveTo: { [Op.gte]: effectiveFrom } }],
      },
      transaction,
    });
    if (!member)
      throw conflict(
        'NOT_IN_ENTITY',
        "The employee is not assigned to this device's entity at that time.",
        'employeeId',
      );

    const existing = await EmployeeBiometricId.findAll({ where: { deviceId }, transaction });
    const idClash = existing.find((m) => m.deviceUserId === deviceUserId && overlaps(m, effectiveFrom, effectiveTo));
    if (idClash) {
      throw conflict(
        'MAPPING_OVERLAP',
        `Device user ${deviceUserId} is already mapped on this device from ${idClash.effectiveFrom}.`,
        'deviceUserId',
      );
    }
    const personClash = existing.find(
      (m) => Number(m.employeeId) === Number(employeeId) && overlaps(m, effectiveFrom, effectiveTo),
    );
    if (personClash) {
      throw conflict(
        'MAPPING_OVERLAP',
        `This person already has device user ${personClash.deviceUserId} on this device.`,
        'employeeId',
      );
    }
    const row = await EmployeeBiometricId.create(
      {
        deviceId,
        employeeId,
        deviceUserId,
        effectiveFrom,
        effectiveTo: effectiveTo ?? null,
        createdByUserId: auth.user.id,
      },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'BIOMETRIC_ID_MAPPED',
        resourceType: 'employee',
        resourceId: employeeId,
        newValue: { device: device.code, deviceUserId, effectiveFrom, effectiveTo: effectiveTo ?? null },
      },
      transaction,
    );
    return row.id;
  });
  return presentMapping(await EmployeeBiometricId.findByPk(id, { include: mappingInclude() }));
}

/** Ends a mapping on a date (kept for history; punches before the end still match). */
export async function endMapping(auth, id, { effectiveTo }, req) {
  await sequelize.transaction(async (transaction) => {
    const row = await EmployeeBiometricId.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Mapping not found.');
    const device = await findDevice(auth, row.deviceId, transaction);
    if (effectiveTo < row.effectiveFrom) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
        { field: 'effectiveTo', message: 'The end date cannot be before the start date.' },
      ]);
    }
    if (row.effectiveTo !== null && row.effectiveTo <= effectiveTo) {
      throw conflict('ALREADY_ENDED', 'This mapping already ends on or before that date.');
    }
    const before = row.effectiveTo;
    await row.update({ effectiveTo }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'BIOMETRIC_ID_ENDED',
        resourceType: 'employee',
        resourceId: row.employeeId,
        oldValue: { device: device.code, deviceUserId: row.deviceUserId, effectiveTo: before },
        newValue: { device: device.code, deviceUserId: row.deviceUserId, effectiveTo },
      },
      transaction,
    );
  });
  return presentMapping(await EmployeeBiometricId.findByPk(id, { include: mappingInclude() }));
}
