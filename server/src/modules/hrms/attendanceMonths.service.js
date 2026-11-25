import { Op } from 'sequelize';
import {
  sequelize,
  AttendanceMonthLock,
  Employee,
  Entity,
  JobExecution,
  SystemSetting,
  User,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { AppError } from '../../utils/AppError.js';
import { addDays, localDate } from '../../utils/workTime.js';
import { calculateEntityPeriod, getTeamMonth } from './attendanceDays.service.js';
import { requireEntityAccess } from './hrms.service.js';
import { entityEmployees } from './schedule.service.js';

/**
 * Monthly approval and lock (spreadsheet row 98) and the processing history with the nightly calculation (row 99).
 */

/** Who the system acts as for whole-entity work: every entity, every employee (never used for a person's request). */
export const SYSTEM_AUTH = {
  user: { id: null },
  employee: { id: 0 },
  role: { code: 'SYSTEM', dataScope: 'ALL' },
  permissions: new Set(['entities.view', 'attendance.view_team']),
};
export const NIGHTLY_SETTING = 'attendance.nightly_calculation';

const monthEnd = (month) => {
  const [y, m] = month.split('-').map(Number);
  return addDays(m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`, -1);
};
const userName = (as) => ({
  model: User,
  as,
  attributes: ['id'],
  include: [{ model: Employee, as: 'employee', attributes: ['displayName'] }],
});

/** What still stands between the month and its approval: days to check and workdays not calculated. */
export async function monthSummary(entity, month) {
  const grid = await getTeamMonth(SYSTEM_AUTH, { entityId: entity.id, month });
  const last = localDate(new Date(), entity.timezone);
  const summary = { people: grid.rows.length, needsReview: 0, notCalculated: 0, byStatus: {} };
  for (const row of grid.rows) {
    for (const day of row.days) {
      if (day.dayType === 'NOT_ASSIGNED' || day.date >= last) continue;
      if (day.statusCode) summary.byStatus[day.statusCode] = (summary.byStatus[day.statusCode] ?? 0) + 1;
      if (day.needsReview) summary.needsReview += 1;
      else if (!day.statusCode && day.dayType === 'WORKDAY') summary.notCalculated += 1;
    }
  }
  return { ...summary, unresolved: summary.needsReview + summary.notCalculated };
}

export async function getMonthStatus(auth, { entityId, month }) {
  const entity = await requireEntityAccess(auth, entityId);
  const lock = await AttendanceMonthLock.findOne({
    where: { entityId: entity.id, periodMonth: month },
    include: [userName('approvedBy'), userName('lockedBy'), userName('reopenedBy')],
  });
  const finished = monthEnd(month) < localDate(new Date(), entity.timezone);
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    month,
    finished,
    status: lock?.status ?? 'OPEN',
    approvedBy: lock?.approvedBy?.employee?.displayName ?? null,
    approvedAt: lock?.approvedAt ?? null,
    lockedBy: lock?.lockedBy?.employee?.displayName ?? null,
    lockedAt: lock?.lockedAt ?? null,
    reopenReason: lock?.reopenReason ?? null,
    reopenedBy: lock?.reopenedBy?.employee?.displayName ?? null,
    reopenedAt: lock?.reopenedAt ?? null,
    summary: await monthSummary(entity, month),
  };
}

/** The month's lock row, created OPEN when missing, locked for this transaction. */
async function lockRow(entity, month, transaction) {
  const where = { entityId: entity.id, periodMonth: month };
  let row = await AttendanceMonthLock.findOne({ where, transaction, lock: transaction.LOCK.UPDATE });
  if (!row) {
    await AttendanceMonthLock.create({ ...where, status: 'OPEN' }, { transaction });
    row = await AttendanceMonthLock.findOne({ where, transaction, lock: transaction.LOCK.UPDATE });
  }
  return row;
}

/**
 * OPEN → APPROVED: only a finished month with nothing left to check. From then on, corrections, imports and
 * recalculation of its days are refused until it is reopened.
 */
export async function approveMonth(auth, { entityId, month }, req) {
  const entity = await requireEntityAccess(auth, entityId);
  if (monthEnd(month) >= localDate(new Date(), entity.timezone)) {
    throw new AppError(409, 'MONTH_NOT_FINISHED', 'A month can be approved only after its last day.');
  }
  await sequelize.transaction(async (transaction) => {
    const row = await lockRow(entity, month, transaction);
    if (row.status !== 'OPEN')
      throw new AppError(409, 'WRONG_STATE', `The month is already ${row.status.toLowerCase()}.`);
    // Counted inside the transaction: the lock row is held, so no correction can slip in meanwhile.
    const summary = await monthSummary(entity, month);
    if (summary.unresolved > 0) {
      throw new AppError(
        409,
        'UNRESOLVED_DAYS',
        `${summary.needsReview} day(s) still need checking and ${summary.notCalculated} workday(s) are not calculated. Resolve them first.`,
      );
    }
    await row.update(
      { status: 'APPROVED', unresolvedCount: 0, approvedByUserId: auth.user.id, approvedAt: new Date() },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'ATTENDANCE_MONTH_APPROVED',
        resourceType: 'entity',
        resourceId: entity.id,
        newValue: { month, byStatus: summary.byStatus, people: summary.people },
      },
      transaction,
    );
  });
  return getMonthStatus(auth, { entityId, month });
}

/** APPROVED → LOCKED: final for payroll. */
export async function lockMonth(auth, { entityId, month }, req) {
  const entity = await requireEntityAccess(auth, entityId);
  await sequelize.transaction(async (transaction) => {
    const row = await lockRow(entity, month, transaction);
    if (row.status !== 'APPROVED') throw new AppError(409, 'WRONG_STATE', 'Approve the month before locking it.');
    await row.update({ status: 'LOCKED', lockedByUserId: auth.user.id, lockedAt: new Date() }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'ATTENDANCE_MONTH_LOCKED',
        resourceType: 'entity',
        resourceId: entity.id,
        newValue: { month },
      },
      transaction,
    );
  });
  return getMonthStatus(auth, { entityId, month });
}

/** APPROVED / LOCKED → OPEN, with a reason (row 108: controlled reopening). */
export async function reopenMonth(auth, { entityId, month, reason }, req) {
  const entity = await requireEntityAccess(auth, entityId);
  await sequelize.transaction(async (transaction) => {
    const row = await lockRow(entity, month, transaction);
    if (row.status === 'OPEN') throw new AppError(409, 'WRONG_STATE', 'The month is already open.');
    const before = row.status;
    await row.update(
      { status: 'OPEN', reopenReason: reason, reopenedByUserId: auth.user.id, reopenedAt: new Date() },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'ATTENDANCE_MONTH_REOPENED',
        resourceType: 'entity',
        resourceId: entity.id,
        oldValue: { month, status: before },
        newValue: { month, status: 'OPEN' },
        reason,
      },
      transaction,
    );
  });
  return getMonthStatus(auth, { entityId, month });
}

/** Months of a year with their lock status (for the overview). */
export async function listMonths(auth, { entityId, year }) {
  const entity = await requireEntityAccess(auth, entityId);
  const rows = await AttendanceMonthLock.findAll({
    where: { entityId: entity.id, periodMonth: { [Op.like]: `${year}-%` } },
  });
  const byMonth = new Map(rows.map((r) => [r.periodMonth, r.status]));
  return Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, '0')}`;
    return { month, status: byMonth.get(month) ?? 'OPEN' };
  });
}

/* ---------------- Nightly calculation and processing history (row 99) ---------------- */

export async function isNightlyOn() {
  const row = await SystemSetting.findByPk(NIGHTLY_SETTING);
  return row?.valueJson === true;
}

export async function setNightly(on, req) {
  const before = await isNightlyOn();
  if (before === on) return;
  await sequelize.transaction(async (transaction) => {
    await SystemSetting.upsert(
      { settingKey: NIGHTLY_SETTING, valueJson: on, changedByUserId: req.auth.user.id },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'SETTING_CHANGED',
        resourceType: 'setting',
        resourceId: NIGHTLY_SETTING,
        oldValue: { enabled: before },
        newValue: { enabled: on },
      },
      transaction,
    );
  });
}

/**
 * The nightly run (worker): when switched on, calculates the last two finished days of every active entity for
 * everyone assigned (two days, so a day missed while the worker was down is caught up). Locked months are skipped.
 */
export async function runNightlyAttendance({ now = new Date(), log } = {}) {
  if (!(await isNightlyOn())) return { enabled: false };
  const entities = await Entity.findAll({ where: { status: 'ACTIVE' } });
  const result = { enabled: true, entities: [] };
  for (const entity of entities) {
    const yesterday = addDays(localDate(now, entity.timezone), -1);
    const from = addDays(yesterday, -1);
    const people = await entityEmployees(SYSTEM_AUTH, entity, from, yesterday);
    const totals = await calculateEntityPeriod(entity, people, from, yesterday, { log });
    result.entities.push({ code: entity.code, from, to: yesterday, ...totals });
  }
  return result;
}

export async function getProcessing(auth) {
  const runs = await JobExecution.findAll({
    where: { jobCode: 'ATTENDANCE_DAILY' },
    order: [['id', 'DESC']],
    limit: 30,
  });
  return {
    nightlyEnabled: await isNightlyOn(),
    runs: runs.map((r) => ({
      id: Number(r.id),
      scheduledFor: r.scheduledFor,
      startedAt: r.startedAt,
      finishedAt: r.finishedAt,
      status: r.status,
      detail: r.detailJson,
    })),
    canChange: auth.permissions.has('attendance.recalculate'),
  };
}
