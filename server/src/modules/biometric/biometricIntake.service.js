import { Op, UniqueConstraintError, literal } from 'sequelize';
import {
  sequelize,
  AttendanceDay,
  AttendancePunch,
  BiometricCollector,
  BiometricDevice,
  BiometricRawPunch,
  BiometricUploadBatch,
  Employee,
  EmployeeBiometricId,
  EmployeeEntityAssignment,
  Entity,
  SystemSetting,
} from '../../database/models/index.js';
import { getEmployeeScope } from '../../services/scope.service.js';
import { hashToken } from '../../services/token.service.js';
import { AppError } from '../../utils/AppError.js';
import { addDays, isValidDate, localDate, zonedToUtc } from '../../utils/workTime.js';
import { resolvePolicy } from '../hrms/attendance.service.js';
import { recalcWithRevision } from '../hrms/attendanceDays.service.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';
import { loadScheduleData, resolveDay } from '../hrms/schedule.service.js';
import { assertMonthOpen } from '../hrms/monthLock.js';
import { deviceIdsForEntity, entitiesForDevice } from './deviceEntities.js';

/**
 * Biometric intake (spreadsheet rows 71–79, 84, 85, 97, 107). Every observation a collector sends is stored once,
 * unchanged, in the raw punch register; then it is matched:
 *   BEFORE_GO_LIVE  older than the device's go-live instant: kept, never used (row 85)
 *   UNMAPPED        no employee has that device user ID on that date: kept until mapped, then re-processed (row 76)
 *   REPEAT          the same person on the same device within the repeat window: kept, not used (row 75)
 *   CONFLICT        the day is in an approved / locked month, or was corrected by hand: kept, day flagged (rows 97, 107)
 *   MAPPED          became a BIOMETRIC attendance punch on its attendance date, and the day is recalculated
 * The collector is told per record: ACCEPTED, ALREADY_STORED, INVALID (permanent) or RETRY (try again later).
 */

export const REPEAT_SETTING = 'biometric.repeat_minutes';
const DEFAULT_REPEAT_MINUTES = 2;
const FUTURE_TOLERANCE_MS = 10 * 60 * 1000;
const MINUTE = 60000;

/* ---------------- Collector authentication (row 187) ---------------- */

/**
 * Machine authentication for collector routes: `Authorization: Bearer opc_…`. The key is compared by its SHA-256
 * hash and never logged. Collectors use no cookies, so these routes need no CSRF token.
 */
export async function requireCollector(req, res, next) {
  const header = req.get('authorization') ?? '';
  const match = /^Bearer (opc_[A-Za-z0-9_-]{20,100})$/.exec(header);
  if (!match) return next(new AppError(401, 'COLLECTOR_UNAUTHENTICATED', 'A valid collector key is required.'));
  const collector = await BiometricCollector.findOne({ where: { credentialHash: hashToken(match[1]) } });
  if (!collector || collector.status !== 'ACTIVE') {
    return next(new AppError(401, 'COLLECTOR_UNAUTHENTICATED', 'This collector key is not valid or was revoked.'));
  }
  req.collector = collector;
  req.log = req.log.child({ collectorId: Number(collector.id) });
  next();
}

export async function repeatMinutes() {
  const row = await SystemSetting.findByPk(REPEAT_SETTING);
  const value = Number(row?.valueJson);
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_REPEAT_MINUTES;
}

/* ---------------- Matching one observation ---------------- */

/** The device clock text ('YYYY-MM-DD HH:MM:SS', entity local time) as a real instant, or null when malformed. */
export function deviceTimeToInstant(text, timeZone) {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(text ?? '');
  if (!m || !isValidDate(m[1]) || Number(m[2]) > 23 || Number(m[3]) > 59 || Number(m[4]) > 59) return null;
  return new Date(zonedToUtc(m[1], `${m[2]}:${m[3]}`, timeZone).getTime() + Number(m[4]) * 1000);
}

/**
 * The attendance date a punch belongs to (rows 54, 91): of the local date and the day before, the one whose shift
 * window (shift ± the policy's punch window) contains the punch and lies closest to it; otherwise the local date.
 * So a 05:30 punch after a 22:00–06:00 night shift goes to the night's start date.
 * `inWindow` says whether a shift window contained the punch (used to pick the entity on a shared device).
 */
async function attendanceDateFor(entity, employeeId, punchAt, transaction) {
  const local = localDate(punchAt, entity.timezone);
  const candidates = [addDays(local, -1), local];
  const data = await loadScheduleData(entity, [employeeId], candidates[0], candidates[1]);
  let best = null;
  for (const date of candidates) {
    const day = resolveDay(data, employeeId, date);
    if (day.dayType !== 'WORKDAY' || !day.timing) continue;
    const policy = await resolvePolicy(entity.id, employeeId, date, { transaction });
    const windowMs = (policy?.overnightWindowMinutes ?? 240) * MINUTE;
    const start = new Date(day.timing.startAt).getTime();
    const end = new Date(day.timing.endAt).getTime();
    const t = punchAt.getTime();
    if (t < start - windowMs || t > end + windowMs) continue;
    const distance = t < start ? start - t : t > end ? t - end : 0;
    if (!best || distance < best.distance) best = { date, distance };
  }
  return { date: best?.date ?? local, inWindow: Boolean(best) };
}

/** Marks a shared-device punch whose entity could not be decided (reprocess picks these up again). */
export const ENTITY_REVIEW_NOTE = 'Needs entity review:';

const memberWhere = (employeeId, entityId, from, to) => ({
  employeeId,
  entityId,
  effectiveFrom: { [Op.lte]: to },
  [Op.or]: [{ effectiveTo: null }, { effectiveTo: { [Op.gte]: from } }],
});

/**
 * The entity and attendance date of a punch. A device serving one entity behaves as before. On a shared device,
 * each served entity that employs the person on its resolved attendance date is an option; one option is used;
 * with several, the one whose shift window contains the punch is used; otherwise nothing is chosen (review).
 */
async function chooseEntity(served, employeeId, punchAt, transaction) {
  const options = [];
  let firstDate = null;
  for (const entity of served) {
    const local = localDate(punchAt, entity.timezone);
    if (served.length > 1) {
      // Skip entities the person has no assignment in around the punch (their schedules are not loaded).
      const near = await EmployeeEntityAssignment.findOne({
        where: memberWhere(employeeId, entity.id, addDays(local, -1), local),
        transaction,
      });
      if (!near) continue;
    }
    const { date, inWindow } = await attendanceDateFor(entity, employeeId, punchAt, transaction);
    firstDate ??= date;
    const member = await EmployeeEntityAssignment.findOne({
      where: memberWhere(employeeId, entity.id, date, date),
      transaction,
    });
    if (member) options.push({ entity, date, inWindow });
  }
  if (options.length === 1) return { ...options[0] };
  if (!options.length) {
    const date = firstDate ?? localDate(punchAt, served[0].timezone);
    return { none: true, note: `The employee is not in ${served.map((e) => e.code).join(' or ')} on ${date}.` };
  }
  const fitting = options.filter((o) => o.inWindow);
  if (fitting.length === 1) return { ...fitting[0] };
  return {
    none: true,
    note: `${ENTITY_REVIEW_NOTE} the employee works for ${options.map((o) => o.entity.code).join(' and ')} then and ${
      fitting.length ? 'both shifts' : 'no shift'
    } fit the punch; no attendance was created.`,
  };
}

/**
 * Decides what an observation means and, when it is a usable punch, creates its attendance punch.
 * @returns {Promise<{ result: string, employeeId?: number, attendancePunchId?: number, note?: string,
 *                     day?: { entityId: number, employeeId: number, date: string } }>}
 */
async function match(device, entity, { deviceUserId, punchAt, excludeRawId, served }, transaction) {
  if (!device.goLiveAt || punchAt < device.goLiveAt) {
    return {
      result: 'BEFORE_GO_LIVE',
      note: device.goLiveAt ? 'Before the go-live of the device.' : 'The device is not live yet.',
    };
  }
  const local = localDate(punchAt, entity.timezone);
  const mapping = await EmployeeBiometricId.findOne({
    where: {
      deviceId: device.id,
      deviceUserId,
      effectiveFrom: { [Op.lte]: local },
      [Op.or]: [{ effectiveTo: null }, { effectiveTo: { [Op.gte]: local } }],
    },
    transaction,
  });
  if (!mapping) return { result: 'UNMAPPED', note: `No employee has user ${deviceUserId} on this device on ${local}.` };
  const employeeId = Number(mapping.employeeId);
  // An inactive person gets no attendance; the raw punch is kept as evidence only (2026-12-02).
  const owner = await Employee.findByPk(employeeId, { attributes: ['status'], transaction });
  if (owner?.status !== 'ACTIVE') {
    return { result: 'CONFLICT', employeeId, note: 'The employee is inactive; the punch is stored only.' };
  }

  const tolerance = (await repeatMinutes()) * MINUTE;
  if (tolerance > 0) {
    const near = await BiometricRawPunch.findOne({
      where: {
        deviceId: device.id,
        employeeId,
        result: 'MAPPED',
        punchAt: { [Op.between]: [new Date(punchAt.getTime() - tolerance), new Date(punchAt.getTime() + tolerance)] },
        ...(excludeRawId ? { id: { [Op.ne]: excludeRawId } } : {}),
      },
      transaction,
    });
    if (near) return { result: 'REPEAT', employeeId, note: 'Scanned again within the repeat window; kept, not used.' };
  }

  const choice = await chooseEntity(served?.length ? served : [entity], employeeId, punchAt, transaction);
  if (choice.none) return { result: 'CONFLICT', employeeId, note: choice.note };
  // The attendance entity (on a shared device, the one the person worked for).
  entity = choice.entity;
  const { date } = choice;
  try {
    await assertMonthOpen(entity.id, date, transaction);
  } catch (error) {
    if (error.code !== 'MONTH_LOCKED') throw error;
    return { result: 'CONFLICT', employeeId, note: `${error.message} Stored only.` };
  }
  const day = await AttendanceDay.findOne({
    where: { employeeId, entityId: entity.id, attendanceDate: date },
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  if (day?.hasManualOverride) {
    // Decision 4: the manual correction wins; the day is flagged for checking.
    const reason = 'A device punch arrived after the manual correction.';
    if (!day.reviewReason?.includes(reason)) {
      await day.update(
        { needsReview: true, reviewReason: `${day.reviewReason ? `${day.reviewReason} ` : ''}${reason}`.slice(0, 500) },
        { transaction },
      );
    }
    return { result: 'CONFLICT', employeeId, note: `${date} was corrected by hand; the correction is kept.` };
  }
  const punch = await AttendancePunch.create(
    {
      employeeId,
      entityId: entity.id,
      attendanceDate: date,
      punchAt,
      // Device in/out codes are not trusted (row 50): the policy reads the punches in time order.
      punchType: 'UNKNOWN',
      source: 'BIOMETRIC',
    },
    { transaction },
  );
  return {
    result: 'MAPPED',
    employeeId,
    attendancePunchId: Number(punch.id),
    day: { entityId: Number(entity.id), employeeId, date },
  };
}

/** Recalculates the touched days (each on its own; a failure leaves the punch for the next calculation). */
async function recalcDays(days, req) {
  const unique = new Map(days.map((d) => [`${d.entityId}|${d.employeeId}|${d.date}`, d]));
  for (const d of unique.values()) {
    const entity = await Entity.findByPk(d.entityId, { attributes: ['timezone'] });
    if (d.date > localDate(new Date(), entity.timezone)) continue;
    try {
      await sequelize.transaction((transaction) =>
        recalcWithRevision({ ...d, action: 'RECALCULATE', reason: 'Device punches', req, transaction }),
      );
    } catch (error) {
      if (error.code !== 'MONTH_LOCKED')
        req.log?.error({ err: error, ...d }, 'Recalculation after device punches failed');
    }
  }
}

/* ---------------- Bulk intake (rows 71, 72, 74, 77) ---------------- */

/**
 * One upload from a collector. Each record is handled on its own (one bad record never rejects the others) and is
 * acknowledged only after it is committed.
 */
export async function intake(collector, { batchKey, records }, req) {
  const receivedAt = new Date();
  let batch = await BiometricUploadBatch.findOne({ where: { collectorId: collector.id, batchKey } });
  if (!batch) {
    try {
      batch = await BiometricUploadBatch.create({ collectorId: collector.id, batchKey, receivedAt });
    } catch (error) {
      if (!(error instanceof UniqueConstraintError)) throw error;
      batch = await BiometricUploadBatch.findOne({ where: { collectorId: collector.id, batchKey } });
    }
  }
  const devices = await BiometricDevice.findAll({
    where: { collectorId: collector.id },
    include: [{ model: Entity, as: 'entity' }],
  });
  const byCode = new Map(devices.map((d) => [d.code, d]));
  const servedBy = new Map();
  for (const d of devices) servedBy.set(d.id, await entitiesForDevice(d));
  const totals = { accepted: 0, duplicate: 0, invalid: 0, unmapped: 0, skippedBeforeGoLive: 0, failed: 0 };
  const results = [];
  const touched = [];
  const lastEvent = new Map();

  for (const record of records) {
    const answer = (status, extra = {}) => results.push({ observationKey: record.observationKey, status, ...extra });
    const device = byCode.get(String(record.deviceCode).toUpperCase());
    if (!device || device.status !== 'ACTIVE') {
      totals.invalid += 1;
      answer('INVALID', { reason: 'Unknown or inactive device for this collector.' });
      continue;
    }
    const punchAt = deviceTimeToInstant(record.deviceTime, device.entity.timezone);
    if (!punchAt) {
      totals.invalid += 1;
      answer('INVALID', { reason: 'The device time is not a valid YYYY-MM-DD HH:MM:SS.' });
      continue;
    }
    if (punchAt.getTime() > receivedAt.getTime() + FUTURE_TOLERANCE_MS) {
      totals.invalid += 1;
      answer('INVALID', { reason: 'The device time is in the future: check the device clock.' });
      continue;
    }
    const already = await BiometricRawPunch.findOne({
      where: {
        [Op.or]: [
          { collectorId: collector.id, observationKey: record.observationKey },
          ...(record.deviceEventKey ? [{ deviceId: device.id, deviceEventKey: record.deviceEventKey }] : []),
        ],
      },
      attributes: ['id', 'result'],
    });
    if (already) {
      totals.duplicate += 1;
      answer('ALREADY_STORED', { result: already.result });
      continue;
    }
    try {
      const outcome = await sequelize.transaction(async (transaction) => {
        const matched = await match(
          device,
          device.entity,
          { deviceUserId: record.deviceUserId, punchAt, served: servedBy.get(device.id) },
          transaction,
        );
        await BiometricRawPunch.create(
          {
            deviceId: device.id,
            collectorId: collector.id,
            observationKey: record.observationKey,
            deviceEventKey: record.deviceEventKey ?? null,
            deviceUserId: record.deviceUserId,
            deviceTime: record.deviceTime,
            punchAt,
            punchCode: record.punchCode ?? null,
            verifyMode: record.verifyMode ?? null,
            batchId: batch.id,
            receivedAt,
            result: matched.result,
            employeeId: matched.employeeId ?? null,
            attendancePunchId: matched.attendancePunchId ?? null,
            note: matched.note ?? null,
          },
          { transaction },
        );
        return matched;
      });
      totals.accepted += 1;
      if (outcome.result === 'UNMAPPED') totals.unmapped += 1;
      if (outcome.result === 'BEFORE_GO_LIVE') totals.skippedBeforeGoLive += 1;
      if (outcome.day) touched.push(outcome.day);
      if (!lastEvent.has(device.id) || lastEvent.get(device.id) < punchAt) lastEvent.set(device.id, punchAt);
      answer('ACCEPTED', { result: outcome.result });
    } catch (error) {
      if (error instanceof UniqueConstraintError) {
        totals.duplicate += 1;
        answer('ALREADY_STORED');
      } else {
        req.log?.error({ err: error, observationKey: record.observationKey }, 'Biometric record failed');
        totals.failed += 1;
        answer('RETRY', { reason: 'Could not be stored now; send it again later.' });
      }
    }
  }

  await recalcDays(touched, req);
  for (const [deviceId, at] of lastEvent) {
    await BiometricDevice.update(
      { lastEventAt: at },
      { where: { id: deviceId, [Op.or]: [{ lastEventAt: null }, { lastEventAt: { [Op.lt]: at } }] } },
    );
  }
  await batch.update({ receivedAt, recordCount: records.length, ...totals });
  return { batchKey, receivedAt, totals: { records: records.length, ...totals }, results };
}

/* ---------------- Re-processing and the raw register (rows 76, 79, 84) ---------------- */

/**
 * Matches stored UNMAPPED and BEFORE_GO_LIVE observations again (after a mapping was added or a go-live moved).
 * The original observation is unchanged; only its result is updated.
 */
export async function reprocess({ entityId, deviceId, deviceUserId }, req) {
  // Also shared-device punches kept for entity review (after the assignments were corrected).
  const where = {
    [Op.or]: [
      { result: ['UNMAPPED', 'BEFORE_GO_LIVE'] },
      { result: 'CONFLICT', attendancePunchId: null, note: { [Op.like]: `${ENTITY_REVIEW_NOTE}%` } },
    ],
  };
  if (entityId) where.deviceId = await deviceIdsForEntity(entityId);
  if (deviceId) where.deviceId = entityId && !where.deviceId.includes(Number(deviceId)) ? [] : deviceId;
  if (deviceUserId) where.deviceUserId = deviceUserId;
  const rows = await BiometricRawPunch.findAll({
    where,
    include: [
      {
        model: BiometricDevice,
        as: 'device',
        include: [{ model: Entity, as: 'entity' }],
      },
    ],
    order: [['punchAt', 'ASC']],
    limit: 5000,
  });
  const totals = { checked: rows.length, mapped: 0, stillUnmapped: 0, other: 0 };
  const touched = [];
  const servedBy = new Map();
  for (const raw of rows) {
    if (!servedBy.has(raw.deviceId)) servedBy.set(raw.deviceId, await entitiesForDevice(raw.device));
    const outcome = await sequelize.transaction(async (transaction) => {
      const matched = await match(
        raw.device,
        raw.device.entity,
        {
          deviceUserId: raw.deviceUserId,
          punchAt: raw.punchAt,
          excludeRawId: raw.id,
          served: servedBy.get(raw.deviceId),
        },
        transaction,
      );
      await raw.update(
        {
          result: matched.result,
          employeeId: matched.employeeId ?? null,
          attendancePunchId: matched.attendancePunchId ?? null,
          note: matched.note ?? null,
        },
        { transaction },
      );
      return matched;
    });
    if (outcome.result === 'MAPPED') totals.mapped += 1;
    else if (outcome.result === 'UNMAPPED' || outcome.result === 'BEFORE_GO_LIVE') totals.stillUnmapped += 1;
    else totals.other += 1;
    if (outcome.day) touched.push(outcome.day);
  }
  await recalcDays(touched, req);
  return totals;
}

export async function listRaw(auth, { entityId, deviceId, result, from, to, deviceUserId, page, limit }) {
  const entity = await requireEntityAccess(auth, entityId);
  const scope = await getEmployeeScope(auth);
  const id = Number(entity.id);
  // A shared device serves several entities: show only what belongs to the selected one.
  //   used punches       → their attendance punch is in this entity
  //   person, not used   → the person is assigned to this entity in the period (REPEAT, CONFLICT …)
  //   nobody (UNMAPPED…) → only to users who see all employees, so they can be investigated
  const visible = [
    { attendancePunchId: { [Op.in]: literal(`(SELECT ap.id FROM attendance_punches ap WHERE ap.entity_id = ${id})`) } },
    {
      attendancePunchId: null,
      employeeId: {
        [Op.in]: literal(
          `(SELECT a.employee_id FROM employee_entity_assignments a WHERE a.entity_id = ${id}
             AND a.effective_from <= ${sequelize.escape(to)}
             AND (a.effective_to IS NULL OR a.effective_to >= ${sequelize.escape(from)}))`,
        ),
      },
    },
    ...(scope.all ? [{ employeeId: null }] : []),
  ];
  const where = {
    ...(deviceId ? { deviceId } : {}),
    ...(result ? { result } : {}),
    ...(deviceUserId ? { deviceUserId } : {}),
    punchAt: {
      [Op.between]: [zonedToUtc(from, '00:00', entity.timezone), zonedToUtc(addDays(to, 1), '00:00', entity.timezone)],
    },
    [Op.and]: [{ [Op.or]: visible }, ...(scope.all ? [] : [{ employeeId: scope.employeeIds }])],
  };
  const { rows, count } = await BiometricRawPunch.findAndCountAll({
    where,
    include: [
      {
        model: BiometricDevice,
        as: 'device',
        attributes: ['id', 'code', 'name'],
        where: { id: await deviceIdsForEntity(entity.id) },
      },
      { association: 'employee', attributes: ['id', 'displayName', 'employeeCode'] },
    ],
    order: [['punchAt', 'DESC']],
    limit,
    offset: (page - 1) * limit,
  });
  return {
    items: rows.map((r) => ({
      id: Number(r.id),
      device: { id: Number(r.device.id), code: r.device.code, name: r.device.name },
      deviceUserId: r.deviceUserId,
      deviceTime: r.deviceTime,
      punchAt: r.punchAt,
      punchCode: r.punchCode,
      verifyMode: r.verifyMode,
      receivedAt: r.receivedAt,
      result: r.result,
      employee: r.employee
        ? { id: Number(r.employee.id), displayName: r.employee.displayName, employeeCode: r.employee.employeeCode }
        : null,
      note: r.note,
    })),
    meta: { page, limit, total: count },
  };
}
