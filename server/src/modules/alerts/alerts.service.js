import { Op } from 'sequelize';
import {
  sequelize,
  AttendanceMonthLock,
  BiometricCollector,
  BiometricDevice,
  BiometricRecoveryRequest,
  Employee,
  Entity,
  HrRequest,
  OperationalAlert,
  PayrollRun,
  PayrollSetting,
  SystemSetting,
  User,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { isRuleEnabled, notifyOnce, usersWithPermission } from '../../services/notifications.service.js';
import { AppError } from '../../utils/AppError.js';
import { localDate } from '../../utils/workTime.js';
import { permittedEntities } from '../hrms/hrms.service.js';

/**
 * Stage 13B — operational alerts (row 191). A check (every 15 minutes in the worker, or "Check now") looks for
 * problems and keeps one OPEN alert per problem: a problem still there only refreshes `last_seen_at`; a problem that
 * is gone is RESOLVED. People are notified once, when an alert opens — never again for the same open problem.
 * Thresholds are settings (`alerts.thresholds`).
 */

export const THRESHOLDS_KEY = 'alerts.thresholds';
export const DEFAULT_THRESHOLDS = Object.freeze({
  collectorOfflineMinutes: 15,
  recoveryLookbackDays: 7,
  backlogDays: 3,
  backlogCount: 5,
});
/** Who is told when an alert of each type opens (decision 2: by permission). */
const RECIPIENTS = {
  COLLECTOR_OFFLINE: 'biometric.view',
  UPLOAD_FAILED: 'biometric.view',
  RECOVERY_FAILED: 'biometric.view',
  APPROVAL_BACKLOG: 'request_setup.manage',
  ATTENDANCE_NOT_LOCKED: 'payroll_runs.process',
  PAYROLL_NOT_LOCKED: 'payroll_runs.process',
};

const previousMonth = (date) => {
  const [y, m] = date.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};

/* ---------------- Thresholds ---------------- */

export async function getThresholds() {
  const row = await SystemSetting.findByPk(THRESHOLDS_KEY);
  return { ...DEFAULT_THRESHOLDS, ...(row?.valueJson ?? {}) };
}

export async function saveThresholds(changes, req) {
  const before = await getThresholds();
  const after = { ...before, ...changes };
  await sequelize.transaction(async (transaction) => {
    await SystemSetting.upsert(
      { settingKey: THRESHOLDS_KEY, valueJson: after, changedByUserId: req.auth.user.id },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'SETTING_CHANGED',
        resourceType: 'setting',
        resourceId: THRESHOLDS_KEY,
        oldValue: before,
        newValue: after,
      },
      transaction,
    );
  });
  return getThresholds();
}

/* ---------------- The checks ---------------- */

/** Each check returns the problems it sees now: { type, entityId, subjectKey, severity, title, details }. */
async function collectorProblems(t, now) {
  const collectors = await BiometricCollector.findAll({ where: { status: 'ACTIVE' } });
  const problems = [];
  for (const c of collectors) {
    const device = await BiometricDevice.findOne({ where: { collectorId: c.id }, attributes: ['entityId'] });
    const entityId = device ? Number(device.entityId) : null;
    const minutesAgo = c.lastHeartbeatAt ? Math.floor((now - c.lastHeartbeatAt.getTime()) / 60000) : null;
    if (c.lastHeartbeatAt && minutesAgo >= t.collectorOfflineMinutes) {
      problems.push({
        type: 'COLLECTOR_OFFLINE',
        entityId,
        subjectKey: `collector:${c.id}`,
        severity: 'CRITICAL',
        title: `Collector ${c.code} (${c.machineLabel}) has not been heard from for ${minutesAgo} minutes`,
        details: { collectorId: Number(c.id), lastHeartbeatAt: c.lastHeartbeatAt, minutes: minutesAgo },
      });
    }
    const failed = Number(c.heartbeatJson?.queue?.failed ?? 0);
    if (failed > 0) {
      problems.push({
        type: 'UPLOAD_FAILED',
        entityId,
        subjectKey: `collector:${c.id}`,
        severity: 'WARNING',
        title: `Collector ${c.code} could not send ${failed} scan(s); they are waiting on the PC`,
        details: { collectorId: Number(c.id), failed },
      });
    }
  }
  return problems;
}

/** A device whose latest recovery in the look-back period failed (a later successful one clears it). */
async function recoveryProblems(t, now) {
  const since = new Date(now.getTime() - t.recoveryLookbackDays * 86400000);
  const rows = await BiometricRecoveryRequest.findAll({
    where: { finishedAt: { [Op.gte]: since }, status: ['DONE', 'FAILED'] },
    order: [['finishedAt', 'DESC']],
  });
  const latest = new Map();
  for (const r of rows) if (!latest.has(Number(r.deviceId))) latest.set(Number(r.deviceId), r);
  const problems = [];
  for (const [deviceId, r] of latest) {
    if (r.status !== 'FAILED') continue;
    const device = await BiometricDevice.findByPk(deviceId, { attributes: ['id', 'code', 'name', 'entityId'] });
    problems.push({
      type: 'RECOVERY_FAILED',
      entityId: device ? Number(device.entityId) : null,
      subjectKey: `device:${deviceId}`,
      severity: 'WARNING',
      title: `Recovery of missing scans failed for device ${device?.code ?? deviceId}`,
      details: { deviceId, recoveryId: Number(r.id), finishedAt: r.finishedAt },
    });
  }
  return problems;
}

/** Too many requests waiting too long in an entity (row 191: approval backlog). */
async function backlogProblems(t, now) {
  const cutoff = new Date(now.getTime() - t.backlogDays * 86400000);
  const rows = await HrRequest.findAll({
    attributes: ['entityId', [sequelize.fn('COUNT', sequelize.col('HrRequest.id')), 'n']],
    where: { status: 'PENDING', createdAt: { [Op.lte]: cutoff } },
    // Requests of inactive people do not count (2026-12-02).
    include: [{ model: Employee, as: 'employee', attributes: [], where: { status: 'ACTIVE' } }],
    group: ['entityId'],
    raw: true,
  });
  const problems = [];
  for (const r of rows) {
    const n = Number(r.n);
    if (n < t.backlogCount) continue;
    const entity = await Entity.findByPk(r.entityId, { attributes: ['id', 'code'] });
    problems.push({
      type: 'APPROVAL_BACKLOG',
      entityId: Number(r.entityId),
      subjectKey: `entity:${r.entityId}`,
      severity: 'WARNING',
      title: `${n} requests in ${entity?.code ?? r.entityId} have waited more than ${t.backlogDays} days for approval`,
      details: { waiting: n, days: t.backlogDays },
    });
  }
  return problems;
}

/**
 * Payroll blockers: last month's attendance still not locked after the payroll attendance cut-off day, and last
 * month's payroll not locked after the payment day (both from the payroll settings in force).
 */
async function payrollProblems(t, now) {
  const problems = [];
  const entities = await Entity.findAll({ where: { status: 'ACTIVE' } });
  for (const entity of entities) {
    const today = localDate(now, entity.timezone);
    const day = Number(today.slice(8, 10));
    const month = previousMonth(today);
    const settings = await PayrollSetting.findOne({
      where: {
        entityId: entity.id,
        effectiveFrom: { [Op.lte]: today },
        [Op.or]: [{ effectiveTo: null }, { effectiveTo: { [Op.gte]: today } }],
      },
      order: [['effectiveFrom', 'DESC']],
    });
    if (!settings) continue; // payroll not set up for this entity
    if (settings.attendanceCutoffDay && day > settings.attendanceCutoffDay) {
      const lock = await AttendanceMonthLock.findOne({ where: { entityId: entity.id, periodMonth: month } });
      if (lock?.status !== 'LOCKED') {
        problems.push({
          type: 'ATTENDANCE_NOT_LOCKED',
          entityId: Number(entity.id),
          subjectKey: `entity:${entity.id}:${month}`,
          severity: 'WARNING',
          title: `${entity.code}: attendance of ${month} is not locked (cut-off day ${settings.attendanceCutoffDay})`,
          details: { month, status: lock?.status ?? 'OPEN', cutoffDay: settings.attendanceCutoffDay },
        });
      }
    }
    if (settings.paymentDay && day > settings.paymentDay) {
      const run = await PayrollRun.findOne({ where: { entityId: entity.id, periodMonth: month } });
      if (run?.status !== 'LOCKED') {
        problems.push({
          type: 'PAYROLL_NOT_LOCKED',
          entityId: Number(entity.id),
          subjectKey: `entity:${entity.id}:${month}`,
          severity: 'CRITICAL',
          title: `${entity.code}: payroll of ${month} is ${run ? run.status.toLowerCase() : 'not started'} after the payment day (${settings.paymentDay})`,
          details: { month, status: run?.status ?? 'NONE', paymentDay: settings.paymentDay },
        });
      }
    }
  }
  return problems;
}

async function notifyOpened(alert) {
  if (!(await isRuleEnabled('OPERATIONAL_ALERT'))) return;
  const users = await usersWithPermission(RECIPIENTS[alert.alertType]);
  for (const recipientUserId of users) {
    await notifyOnce({
      recipientUserId,
      eventCode: 'OPERATIONAL_ALERT',
      entityType: 'operational_alert',
      entityId: alert.id,
      title: alert.title.slice(0, 200),
      body: alert.severity === 'CRITICAL' ? 'Critical: please look at it now.' : null,
      key: `alert:${alert.id}:opened:${recipientUserId}`,
    });
  }
}

/**
 * Runs every check, opens new alerts (and notifies), refreshes the ones still there and resolves the rest.
 * Returns { opened, stillOpen, resolved }.
 */
export async function runChecks({ now = new Date() } = {}) {
  const t = await getThresholds();
  const found = [
    ...(await collectorProblems(t, now)),
    ...(await recoveryProblems(t, now)),
    ...(await backlogProblems(t, now)),
    ...(await payrollProblems(t, now)),
  ];
  const seen = new Set();
  let opened = 0;
  let stillOpen = 0;
  for (const p of found) {
    const openKey = `${p.type}:${p.subjectKey}`;
    seen.add(openKey);
    const existing = await OperationalAlert.findOne({ where: { openKey } });
    if (existing) {
      await existing.update({ lastSeenAt: now, title: p.title, detailsJson: p.details, severity: p.severity });
      stillOpen += 1;
      continue;
    }
    let alert;
    try {
      alert = await OperationalAlert.create({
        alertType: p.type,
        entityId: p.entityId,
        subjectKey: p.subjectKey,
        severity: p.severity,
        status: 'OPEN',
        title: p.title.slice(0, 200),
        detailsJson: p.details,
        firstSeenAt: now,
        lastSeenAt: now,
        openKey,
      });
    } catch (error) {
      // Another worker opened the same alert a moment ago (unique open_key): nothing more to do.
      if (error.name === 'SequelizeUniqueConstraintError') continue;
      throw error;
    }
    opened += 1;
    await notifyOpened(alert);
  }
  const open = await OperationalAlert.findAll({ where: { status: 'OPEN' } });
  let resolved = 0;
  for (const a of open) {
    if (seen.has(a.openKey)) continue;
    await a.update({ status: 'RESOLVED', resolvedAt: now, openKey: null });
    resolved += 1;
  }
  return { opened, stillOpen, resolved };
}

/* ---------------- The Alerts page ---------------- */

const present = (a) => ({
  id: Number(a.id),
  type: a.alertType,
  entity: a.entity ? { id: Number(a.entity.id), code: a.entity.code, name: a.entity.name } : null,
  severity: a.severity,
  status: a.status,
  title: a.title,
  details: a.detailsJson ?? {},
  firstSeenAt: a.firstSeenAt,
  lastSeenAt: a.lastSeenAt,
  resolvedAt: a.resolvedAt,
  acknowledgedBy: a.acknowledgedBy?.employee?.displayName ?? null,
  acknowledgedAt: a.acknowledgedAt,
});

/** Alerts of the entities the user may open (and alerts without an entity); Admins see all. */
async function visibleWhere(auth) {
  if (auth.role.dataScope === 'ALL') return {};
  const ids = (await permittedEntities(auth)).map((e) => Number(e.id));
  return { [Op.or]: [{ entityId: null }, { entityId: ids }] };
}

export async function listAlerts(auth, { status = 'OPEN' } = {}) {
  const rows = await OperationalAlert.findAll({
    where: { ...(await visibleWhere(auth)), ...(status === 'ALL' ? {} : { status }) },
    include: [
      { model: Entity, as: 'entity', attributes: ['id', 'code', 'name'] },
      {
        model: User,
        as: 'acknowledgedBy',
        attributes: ['id'],
        include: [{ model: Employee, as: 'employee', attributes: ['id', 'displayName'] }],
      },
    ],
    order: [
      ['status', 'ASC'],
      ['lastSeenAt', 'DESC'],
    ],
    limit: 500,
  });
  return rows.map(present);
}

/** "I am on it": recorded once; the alert stays open until the problem is gone. */
export async function acknowledge(auth, id, req) {
  const alert = await OperationalAlert.findOne({ where: { id, ...(await visibleWhere(auth)) } });
  if (!alert) throw new AppError(404, 'NOT_FOUND', 'Alert not found.');
  if (alert.status !== 'OPEN') throw new AppError(409, 'WRONG_STATE', 'This alert is already resolved.');
  if (alert.acknowledgedAt) throw new AppError(409, 'WRONG_STATE', 'This alert has already been acknowledged.');
  await sequelize.transaction(async (transaction) => {
    await alert.update({ acknowledgedByUserId: auth.user.id, acknowledgedAt: new Date() }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'ALERT_ACKNOWLEDGED',
        resourceType: 'operational_alert',
        resourceId: alert.id,
        newValue: { type: alert.alertType, title: alert.title },
      },
      transaction,
    );
  });
  return (await listAlerts(auth, { status: 'ALL' })).find((a) => a.id === Number(id));
}
