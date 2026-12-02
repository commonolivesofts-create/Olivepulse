import { QueryTypes } from 'sequelize';
import {
  sequelize,
  Employee,
  EntityFinancialYear,
  EntityStatutoryProfile,
  GroupProfile,
  User,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { AppError } from '../../utils/AppError.js';
import { localDate } from '../../utils/workTime.js';
import { permittedEntities, requireEntityAccess } from '../hrms/hrms.service.js';

/**
 * Stage 11D — the group profile (row 7), the entity statutory profile (row 9, private), the entity financial year
 * (row 10, dated history) and the group overview (row 12: headcount, present and on leave today per entity; payroll
 * totals of the last locked month only for people with payroll access).
 */

const invalid = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);
const byUser = {
  model: User,
  as: 'updatedBy',
  attributes: ['id'],
  include: [{ model: Employee, as: 'employee', attributes: ['id', 'displayName'] }],
};
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const pad = (n) => String(n).padStart(2, '0');

/* ---------------- Group profile (row 7) ---------------- */

const presentGroup = (g) =>
  g && {
    code: g.code,
    name: g.name,
    address: g.address,
    email: g.email,
    phone: g.phone,
    status: g.status,
    updatedAt: g.updatedAt,
  };

export async function getGroupProfile() {
  return presentGroup(await GroupProfile.findOne({ order: [['id', 'ASC']] }));
}

/** One group (row 7): saved in place; the audit log keeps the old values. */
export async function saveGroupProfile(auth, body, req) {
  await sequelize.transaction(async (transaction) => {
    const existing = await GroupProfile.findOne({ order: [['id', 'ASC']], transaction, lock: transaction.LOCK.UPDATE });
    const before = presentGroup(existing);
    const values = { ...body, updatedByUserId: auth.user.id };
    const row = existing
      ? await existing.update(values, { transaction })
      : await GroupProfile.create(values, { transaction });
    const { updatedAt: _u, ...newValue } = presentGroup(row);
    const { updatedAt: _b, ...oldValue } = before ?? {};
    await recordAudit(
      {
        ...auditContext(req),
        action: 'GROUP_PROFILE_UPDATED',
        resourceType: 'group',
        resourceId: row.id,
        oldValue: before ? oldValue : null,
        newValue,
      },
      transaction,
    );
  });
  return getGroupProfile();
}

/* ---------------- Entity statutory profile (row 9) ---------------- */

export const STATUTORY_FIELDS = [
  'legalName',
  'registeredAddress',
  'jurisdiction',
  'registrationNo',
  'pan',
  'tan',
  'gstin',
  'pfCode',
  'esiCode',
  'ptRegistration',
];

export async function getStatutory(auth, entityId) {
  const entity = await requireEntityAccess(auth, entityId);
  const row = await EntityStatutoryProfile.findByPk(entity.id, { include: [byUser] });
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    ...Object.fromEntries(STATUTORY_FIELDS.map((f) => [f, row?.[f] ?? null])),
    updatedAt: row?.updatedAt ?? null,
    updatedBy: row?.updatedBy?.employee?.displayName ?? null,
  };
}

/** Private values: the audit log records which fields changed, never the numbers themselves. */
export async function saveStatutory(auth, entityId, body, req) {
  const entity = await requireEntityAccess(auth, entityId);
  await sequelize.transaction(async (transaction) => {
    const existing = await EntityStatutoryProfile.findByPk(entity.id, { transaction, lock: transaction.LOCK.UPDATE });
    const changed = STATUTORY_FIELDS.filter((f) => f in body && (existing?.[f] ?? null) !== body[f]);
    if (changed.length === 0) return;
    const values = { ...body, updatedByUserId: auth.user.id };
    if (existing) await existing.update(values, { transaction });
    else await EntityStatutoryProfile.create({ entityId: entity.id, ...values }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'ENTITY_STATUTORY_UPDATED',
        resourceType: 'entity',
        resourceId: entity.id,
        newValue: { fields: changed },
      },
      transaction,
    );
  });
  return getStatutory(auth, entityId);
}

/* ---------------- Financial year (row 10) ---------------- */

/** The financial year that contains `date` for a start month, as { label, from, to }. */
export function financialYearOf(startMonth, date) {
  const [y, m] = date.split('-').map(Number);
  const startYear = m >= startMonth ? y : y - 1;
  const from = `${startYear}-${pad(startMonth)}-01`;
  const endMonth = startMonth === 1 ? 12 : startMonth - 1;
  const endYear = startMonth === 1 ? startYear : startYear + 1;
  const lastDay = new Date(Date.UTC(endYear, endMonth, 0)).getUTCDate();
  const to = `${endYear}-${pad(endMonth)}-${pad(lastDay)}`;
  const label = startMonth === 1 ? String(startYear) : `${startYear}–${String(endYear).slice(-2)}`;
  return { label, from, to };
}

export async function getFinancialYears(auth, entityId) {
  const entity = await requireEntityAccess(auth, entityId);
  const rows = await EntityFinancialYear.findAll({
    where: { entityId: entity.id },
    include: [{ ...byUser, as: 'createdBy' }],
    order: [['effectiveFrom', 'DESC']],
  });
  const today = localDate(new Date(), entity.timezone);
  const inForce = rows.find((r) => r.effectiveFrom <= today) ?? null;
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    current: inForce
      ? {
          startMonth: inForce.startMonth,
          startMonthName: MONTHS[inForce.startMonth - 1],
          ...financialYearOf(inForce.startMonth, today),
        }
      : null,
    history: rows.map((r) => ({
      id: Number(r.id),
      startMonth: r.startMonth,
      startMonthName: MONTHS[r.startMonth - 1],
      effectiveFrom: r.effectiveFrom,
      createdBy: r.createdBy?.employee?.displayName ?? null,
      createdAt: r.createdAt,
    })),
  };
}

/**
 * Adds a dated setting (row 10: "maintain effective dates; never recalculate history"): it starts on the first day
 * of a month after the latest one; earlier settings are never changed.
 */
export async function addFinancialYear(auth, entityId, { startMonth, effectiveFrom }, req) {
  const entity = await requireEntityAccess(auth, entityId);
  if (!effectiveFrom.endsWith('-01')) throw invalid('effectiveFrom', 'Start on the first day of a month.');
  await sequelize.transaction(async (transaction) => {
    const latest = await EntityFinancialYear.findOne({
      where: { entityId: entity.id },
      order: [['effectiveFrom', 'DESC']],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (latest && effectiveFrom <= latest.effectiveFrom) {
      throw invalid('effectiveFrom', `Choose a date after ${latest.effectiveFrom}, when the current setting starts.`);
    }
    if (latest && latest.startMonth === startMonth) {
      throw invalid('startMonth', 'This is already the start month in force.');
    }
    const row = await EntityFinancialYear.create(
      { entityId: entity.id, startMonth, effectiveFrom, createdByUserId: auth.user.id },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'FINANCIAL_YEAR_SET',
        resourceType: 'entity',
        resourceId: entity.id,
        oldValue: latest ? { startMonth: latest.startMonth, effectiveFrom: latest.effectiveFrom } : null,
        newValue: { id: Number(row.id), startMonth, effectiveFrom },
      },
      transaction,
    );
  });
  return getFinancialYears(auth, entityId);
}

/* ---------------- Group overview (row 12) ---------------- */

export async function getOverview(auth) {
  const entities = await permittedEntities(auth);
  const withPayroll = auth.permissions.has('payroll_runs.view');
  const out = [];
  for (const entity of entities) {
    const date = localDate(new Date(), entity.timezone);
    const replacements = { entityId: entity.id, date };
    const [counts] = await sequelize.query(
      `SELECT
           (SELECT COUNT(DISTINCT a.employee_id) FROM employee_entity_assignments a
              JOIN employees e ON e.id = a.employee_id AND e.status = 'ACTIVE'
             WHERE a.entity_id = :entityId AND a.effective_from <= :date
               AND (a.effective_to IS NULL OR a.effective_to >= :date)) AS headcount,
           (SELECT COUNT(*) FROM attendance_days d
              JOIN employees de ON de.id = d.employee_id AND de.status = 'ACTIVE'
             WHERE d.entity_id = :entityId AND d.attendance_date = :date
               AND d.status_code IN ('PRESENT', 'HALF_DAY')) AS present,
           (SELECT COUNT(DISTINCT r.employee_id) FROM leave_requests r
              JOIN employees le ON le.id = r.employee_id AND le.status = 'ACTIVE'
             WHERE r.entity_id = :entityId AND r.status = 'APPROVED'
               AND r.from_date <= :date AND r.to_date >= :date) AS onLeave`,
      { replacements, type: QueryTypes.SELECT },
    );
    const row = {
      entity: { id: Number(entity.id), code: entity.code, name: entity.name },
      date,
      headcount: Number(counts.headcount),
      present: Number(counts.present),
      onLeave: Number(counts.onLeave),
    };
    if (withPayroll) {
      const [payroll] = await sequelize.query(
        `SELECT r.period_month AS periodMonth, COUNT(pe.id) AS people,
                COALESCE(SUM(pe.gross), 0) AS gross, COALESCE(SUM(pe.net_pay), 0) AS netPay
           FROM payroll_runs r
           LEFT JOIN payroll_employees pe ON pe.run_id = r.id
          WHERE r.entity_id = :entityId AND r.status = 'LOCKED'
          GROUP BY r.id, r.period_month
          ORDER BY r.period_month DESC
          LIMIT 1`,
        { replacements, type: QueryTypes.SELECT },
      );
      row.payroll = payroll
        ? {
            periodMonth: payroll.periodMonth,
            people: Number(payroll.people),
            gross: Number(payroll.gross).toFixed(2),
            netPay: Number(payroll.netPay).toFixed(2),
          }
        : null;
    }
    out.push(row);
  }
  const sum = (k) => out.reduce((s, r) => s + r[k], 0);
  return {
    group: await getGroupProfile(),
    showsPayroll: withPayroll,
    totals: { headcount: sum('headcount'), present: sum('present'), onLeave: sum('onLeave') },
    entities: out,
  };
}
