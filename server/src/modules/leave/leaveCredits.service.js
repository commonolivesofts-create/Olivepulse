import { UniqueConstraintError } from 'sequelize';
import {
  sequelize,
  Entity,
  JobExecution,
  LeaveLedgerEntry,
  LeaveType,
  SystemSetting,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { AppError } from '../../utils/AppError.js';
import { addDays, localDate } from '../../utils/workTime.js';
import { SYSTEM_AUTH } from '../hrms/attendanceMonths.service.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';
import { entityEmployees } from '../hrms/schedule.service.js';
import { yearTotals } from './leaveBalances.service.js';
import { resolveLeavePolicy } from './leaveSetup.service.js';

/**
 * Leave credits (spreadsheet rows 114, 115): yearly and monthly accrual, and year-end carry-forward / expiry.
 * Every posting has a period key and a unique index, so running a period twice — by hand, by the worker, or both at
 * once — never credits twice (idempotent period posting).
 *
 * Product-owner decisions (2026-11-25): a yearly credit is pro-rata for someone who joins during the year (months
 * left, counting the joining month, rounded down to half days); a monthly credit is earned by being in the entity on
 * any day of that month.
 */

export const AUTO_SETTING = 'leave.auto_credit';
const round2 = (n) => Math.round(n * 100) / 100;
const floorHalf = (n) => Math.floor(n * 2) / 2;
const pad = (n) => String(n).padStart(2, '0');

function periodRange(period) {
  if (/^\d{4}$/.test(period)) return { cycle: 'YEARLY', from: `${period}-01-01`, to: `${period}-12-31` };
  const [y, m] = period.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`;
  return { cycle: 'MONTHLY', from: `${period}-01`, to: addDays(next, -1) };
}

/** First day of the period on which the person belongs to the entity, or null. */
export function firstDayIn(ranges, from, to) {
  const starts = ranges
    .filter((r) => r.effectiveFrom <= to && (r.effectiveTo === null || r.effectiveTo >= from))
    .map((r) => (r.effectiveFrom > from ? r.effectiveFrom : from));
  return starts.length ? starts.sort()[0] : null;
}

/** A yearly credit for someone whose first day in the entity that year is `start` (pro-rata, half days). */
export const yearlyUnits = (entitlementDays, start) =>
  floorHalf((entitlementDays * (12 - Number(start.slice(5, 7)) + 1)) / 12);

/**
 * Posts the credits of one period for everyone of the entity: 'YYYY' = yearly policies, 'YYYY-MM' = monthly ones.
 * The maximum balance of the policy caps the credit. `leaveTypeId` limits it to one leave type.
 */
export async function creditPeriod(entity, period, { actorUserId = null, leaveTypeId = null } = {}) {
  const { cycle, from, to } = periodRange(period);
  const totals = { credited: 0, days: 0, alreadyDone: 0, capped: 0, noPolicy: 0 };
  const types = await LeaveType.findAll({
    where: { entityId: entity.id, status: 'ACTIVE', ...(leaveTypeId ? { id: leaveTypeId } : {}) },
  });
  const people = await entityEmployees(SYSTEM_AUTH, entity, from, to);
  for (const { employee, ranges } of people) {
    const start = firstDayIn(ranges, from, to);
    if (!start) continue;
    for (const type of types) {
      const policy = await resolveLeavePolicy(type.id, employee.id, start);
      if (!policy || policy.accrualCycle !== cycle) {
        totals.noPolicy += 1;
        continue;
      }
      let units =
        cycle === 'MONTHLY' ? round2(policy.entitlementDays / 12) : yearlyUnits(policy.entitlementDays, start);
      try {
        await sequelize.transaction(async (transaction) => {
          const year = Number(start.slice(0, 4));
          if (policy.maxBalance != null) {
            const now = (await yearTotals(entity.id, [employee.id], year, { transaction })).get(
              `${employee.id}|${type.id}`,
            );
            const room = round2(policy.maxBalance - (now?.balance ?? 0));
            if (room < units) {
              units = Math.max(0, room);
              totals.capped += 1;
            }
          }
          if (units <= 0) return;
          await LeaveLedgerEntry.create(
            {
              employeeId: employee.id,
              entityId: entity.id,
              leaveTypeId: type.id,
              entryType: 'ACCRUAL',
              units,
              effectiveDate: start,
              periodKey: period,
              reason: cycle === 'MONTHLY' ? `Monthly credit ${period}` : `Yearly credit ${period}`,
              createdByUserId: actorUserId,
            },
            { transaction },
          );
          totals.credited += 1;
          totals.days = round2(totals.days + units);
        });
      } catch (error) {
        if (!(error instanceof UniqueConstraintError)) throw error;
        totals.alreadyDone += 1;
      }
    }
  }
  return { period, ...totals };
}

/**
 * Year end (row 115): what is left of a year carries into the next one up to the policy's carry-forward maximum
 * (empty = everything); the rest expires. Posted as EXPIRY on 31 December and CARRY_FORWARD on 1 January, each once.
 * A negative balance (only possible where the type allows it) carries over in full.
 */
export async function yearEnd(entity, year, { actorUserId = null } = {}) {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const totals = { carried: 0, carriedDays: 0, expiredDays: 0, alreadyDone: 0 };
  const types = await LeaveType.findAll({ where: { entityId: entity.id } });
  const people = await entityEmployees(SYSTEM_AUTH, entity, from, to);
  const balances = await yearTotals(
    entity.id,
    people.map((p) => Number(p.employee.id)),
    year,
  );
  for (const { employee } of people) {
    for (const type of types) {
      const balance = balances.get(`${employee.id}|${type.id}`)?.balance ?? 0;
      if (balance === 0) continue;
      const policy = await resolveLeavePolicy(type.id, employee.id, to);
      const max = policy?.carryForwardMax;
      const carry = balance < 0 || max == null ? balance : Math.min(balance, max);
      const expire = round2(balance - carry);
      const base = { employeeId: employee.id, entityId: entity.id, leaveTypeId: type.id, createdByUserId: actorUserId };
      try {
        await sequelize.transaction(async (transaction) => {
          if (expire > 0) {
            await LeaveLedgerEntry.create(
              {
                ...base,
                entryType: 'EXPIRY',
                units: -expire,
                effectiveDate: to,
                periodKey: String(year),
                reason: `Not carried into ${year + 1}`,
              },
              { transaction },
            );
          }
          if (carry !== 0) {
            await LeaveLedgerEntry.create(
              {
                ...base,
                entryType: 'CARRY_FORWARD',
                units: carry,
                effectiveDate: `${year + 1}-01-01`,
                periodKey: String(year + 1),
                reason: `Carried from ${year}`,
              },
              { transaction },
            );
          }
        });
        totals.carried += 1;
        totals.carriedDays = round2(totals.carriedDays + carry);
        totals.expiredDays = round2(totals.expiredDays + expire);
      } catch (error) {
        if (!(error instanceof UniqueConstraintError)) throw error;
        totals.alreadyDone += 1;
      }
    }
  }
  return { year, ...totals };
}

/* ---------------- Manual runs (HR) ---------------- */

export async function runCredits(auth, { entityId, period }, req) {
  const entity = await requireEntityAccess(auth, entityId);
  const today = localDate(new Date(), entity.timezone);
  if (periodRange(period).from > today) throw new AppError(400, 'FUTURE_PERIOD', 'This period has not started yet.');
  const result = await creditPeriod(entity, period, { actorUserId: auth.user.id });
  await recordAudit({
    ...auditContext(req),
    action: 'LEAVE_CREDITS_POSTED',
    resourceType: 'entity',
    resourceId: entity.id,
    newValue: result,
  });
  return result;
}

export async function runYearEnd(auth, { entityId, year }, req) {
  const entity = await requireEntityAccess(auth, entityId);
  if (`${year}-12-31` >= localDate(new Date(), entity.timezone)) {
    throw new AppError(409, 'YEAR_NOT_FINISHED', `${year} has not ended yet.`);
  }
  const result = await yearEnd(entity, year, { actorUserId: auth.user.id });
  await recordAudit({
    ...auditContext(req),
    action: 'LEAVE_YEAR_END_POSTED',
    resourceType: 'entity',
    resourceId: entity.id,
    newValue: result,
  });
  return result;
}

/* ---------------- Automatic credits (worker) ---------------- */

export async function isAutoOn() {
  return (await SystemSetting.findByPk(AUTO_SETTING))?.valueJson === true;
}

export async function setAuto(on, req) {
  const before = await isAutoOn();
  if (before === on) return;
  await sequelize.transaction(async (transaction) => {
    await SystemSetting.upsert(
      { settingKey: AUTO_SETTING, valueJson: on, changedByUserId: req.auth.user.id },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'SETTING_CHANGED',
        resourceType: 'setting',
        resourceId: AUTO_SETTING,
        oldValue: { enabled: before },
        newValue: { enabled: on },
      },
      transaction,
    );
  });
}

/**
 * The daily worker run: when switched on, posts this year's yearly credits, this month's monthly credits and, from
 * 1 January, last year's carry-forward. All idempotent, so running every day only fills what is missing.
 */
export async function runAutoCredits({ now = new Date() } = {}) {
  if (!(await isAutoOn())) return { enabled: false };
  const result = { enabled: true, entities: [] };
  for (const entity of await Entity.findAll({ where: { status: 'ACTIVE' } })) {
    const today = localDate(now, entity.timezone);
    const year = Number(today.slice(0, 4));
    result.entities.push({
      code: entity.code,
      yearEnd: await yearEnd(entity, year - 1),
      yearly: await creditPeriod(entity, String(year)),
      monthly: await creditPeriod(entity, today.slice(0, 7)),
    });
  }
  return result;
}

export async function getCreditSettings() {
  const runs = await JobExecution.findAll({ where: { jobCode: 'LEAVE_CREDITS' }, order: [['id', 'DESC']], limit: 30 });
  return {
    autoEnabled: await isAutoOn(),
    runs: runs.map((r) => ({
      id: Number(r.id),
      startedAt: r.startedAt,
      finishedAt: r.finishedAt,
      status: r.status,
      detail: r.detailJson,
    })),
  };
}
