import { Op } from 'sequelize';
import { LeaveLedgerEntry, LeavePolicy, LeaveType } from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { AppError } from '../../utils/AppError.js';
import { localDate } from '../../utils/workTime.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';
import { entityEmployees } from '../hrms/schedule.service.js';
import { adjust, emptyTotals, pendingTotals, summaryOf, yearTotals } from './leaveBalances.service.js';
import { creditPeriod, firstDayIn, isAutoOn, yearlyUnits } from './leaveCredits.service.js';
import { createPolicy, createType, resolveLeavePolicy, updatePolicy } from './leaveSetup.service.js';

/**
 * Annual Paid Leave (enhancement stage 3, approved 2026-12-01). Nothing new underneath: a leave type, an entity
 * policy, per-person override policies and ledger credits, all from the existing leave module.
 *   - Default 5 days a year, paid, calendar leave year, no negative balance, nothing carried forward (decision 5).
 *   - Someone who joins during the year gets the existing pro-rata yearly credit (months left, half days).
 *   - An existing annual type or policy is reused and never overwritten; a credit already posted is never posted
 *     again (the ledger's unique period key), so allocating twice adds nothing.
 *   - New joiners get their credit from the daily automatic credits (when switched on) or the next allocation.
 * Every write needs `confirm: true`; without it the same call only previews.
 */

export const ANNUAL = { code: 'ANNUAL', name: 'Annual Paid Leave', days: 5 };
const round2 = (n) => Math.round(n * 100) / 100;
const yearStart = (year) => `${year}-01-01`;
const yearEnd = (year) => `${year}-12-31`;

/** The entity's annual leave type: code ANNUAL, or an existing type whose name says "annual". */
async function findAnnualType(entityId) {
  const types = await LeaveType.findAll({ where: { entityId, status: 'ACTIVE' }, order: [['id', 'ASC']] });
  return types.find((t) => t.code === ANNUAL.code) ?? types.find((t) => /annual/i.test(t.name)) ?? null;
}

/** The entity-wide policy of the type that applies at some point in the year. */
async function findEntityPolicy(typeId, year) {
  return LeavePolicy.findOne({
    where: {
      leaveTypeId: typeId,
      employeeId: null,
      status: 'ACTIVE',
      effectiveFrom: { [Op.lte]: yearEnd(year) },
      [Op.or]: [{ effectiveTo: null }, { effectiveTo: { [Op.gte]: yearStart(year) } }],
    },
    order: [['effectiveFrom', 'DESC']],
  });
}

async function checkYear(entity, year) {
  if (yearStart(year) > localDate(new Date(), entity.timezone)) {
    throw new AppError(400, 'FUTURE_PERIOD', `${year} has not started yet.`);
  }
}

/** Per person: entitlement, where it comes from, what is already credited, what allocating would add, balances. */
export async function previewAllocation(auth, { entityId, year }) {
  const entity = await requireEntityAccess(auth, entityId);
  const type = await findAnnualType(entity.id);
  const entityPolicy = type ? await findEntityPolicy(type.id, year) : null;
  const people = await entityEmployees(auth, entity, yearStart(year), yearEnd(year));
  const ids = people.map((p) => Number(p.employee.id));
  const [totals, pending, credits] = type
    ? await Promise.all([
        yearTotals(entity.id, ids, year),
        pendingTotals(entity.id, ids, year),
        LeaveLedgerEntry.findAll({
          where: { leaveTypeId: type.id, employeeId: ids, entryType: 'ACCRUAL', periodKey: String(year) },
          attributes: ['employeeId', 'units'],
        }),
      ])
    : [new Map(), new Map(), []];
  const credited = new Map(credits.map((c) => [Number(c.employeeId), Number(c.units)]));
  const rows = [];
  for (const { employee, ranges } of people) {
    const id = Number(employee.id);
    const start = firstDayIn(ranges, yearStart(year), yearEnd(year));
    const policy = type ? await resolveLeavePolicy(type.id, id, start) : null;
    const source = policy ? (policy.employeeId ? 'OVERRIDE' : 'ENTITY') : entityPolicy ? 'ENTITY' : 'NEW';
    const entitlementDays = policy ? Number(policy.entitlementDays) : ANNUAL.days;
    const cycle = policy?.accrualCycle ?? 'YEARLY';
    const already = credited.has(id);
    const t = totals.get(`${id}|${type?.id}`) ?? emptyTotals();
    rows.push({
      employee: { id, employeeCode: employee.employeeCode, name: employee.displayName },
      firstDay: start,
      entitlementDays,
      source,
      cycle,
      allocated: already ? credited.get(id) : 0,
      willAdd: already || cycle !== 'YEARLY' ? 0 : yearlyUnits(entitlementDays, start),
      ...summaryOf(t, pending.get(`${id}|${type?.id}`) ?? 0),
    });
  }
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    year,
    leaveType: type
      ? { exists: true, id: Number(type.id), code: type.code, name: type.name, isPaid: type.isPaid }
      : { exists: false, code: ANNUAL.code, name: ANNUAL.name, isPaid: true },
    policy: entityPolicy
      ? {
          exists: true,
          id: Number(entityPolicy.id),
          entitlementDays: Number(entityPolicy.entitlementDays),
          accrualCycle: entityPolicy.accrualCycle,
          carryForwardMax: entityPolicy.carryForwardMax,
        }
      : { exists: false, entitlementDays: ANNUAL.days, accrualCycle: 'YEARLY', carryForwardMax: 0 },
    autoCredits: await isAutoOn(),
    rows,
    totals: {
      people: rows.length,
      toAllocate: rows.filter((r) => r.willAdd > 0).length,
      days: round2(rows.reduce((s, r) => s + r.willAdd, 0)),
      alreadyAllocated: rows.filter((r) => r.allocated > 0).length,
    },
  };
}

/** Creates what is missing (type, entity policy) and posts the year's credits once. Needs `confirm: true`. */
export async function allocate(auth, { entityId, year, confirm }, req) {
  const entity = await requireEntityAccess(auth, entityId);
  await checkYear(entity, year);
  if (confirm !== true) return { applied: false, preview: await previewAllocation(auth, { entityId, year }) };
  let type = await findAnnualType(entity.id);
  const created = { type: false, policy: false };
  if (!type) {
    const made = await createType(
      auth,
      {
        entityId: entity.id,
        code: ANNUAL.code,
        name: ANNUAL.name,
        isPaid: true,
        allowsHalfDay: true,
        countsNonWorkingDays: false,
        allowNegativeBalance: false,
      },
      req,
    );
    type = await LeaveType.findByPk(made.id);
    created.type = true;
  }
  let policy = await findEntityPolicy(type.id, year);
  if (!policy) {
    const made = await createPolicy(
      auth,
      {
        leaveTypeId: Number(type.id),
        entitlementDays: ANNUAL.days,
        accrualCycle: 'YEARLY',
        carryForwardMax: 0,
        effectiveFrom: yearStart(year),
      },
      req,
    );
    policy = await LeavePolicy.findByPk(made.id);
    created.policy = true;
  }
  const options = { actorUserId: auth.user.id, leaveTypeId: type.id };
  let credits;
  if (policy.accrualCycle === 'YEARLY') {
    credits = await creditPeriod(entity, String(year), options);
  } else {
    // A monthly policy (kept as it is): post every month of the year that has started.
    const today = localDate(new Date(), entity.timezone);
    credits = { credited: 0, days: 0, alreadyDone: 0 };
    for (let m = 1; m <= 12 && `${year}-${String(m).padStart(2, '0')}-01` <= today; m += 1) {
      const r = await creditPeriod(entity, `${year}-${String(m).padStart(2, '0')}`, options);
      credits = {
        credited: credits.credited + r.credited,
        days: round2(credits.days + r.days),
        alreadyDone: credits.alreadyDone + r.alreadyDone,
      };
    }
  }
  const result = {
    year,
    leaveType: type.code,
    created,
    credited: credits.credited,
    days: credits.days,
    alreadyDone: credits.alreadyDone,
  };
  await recordAudit({
    ...auditContext(req),
    action: 'ANNUAL_LEAVE_ALLOCATED',
    resourceType: 'entity',
    resourceId: entity.id,
    newValue: result,
  });
  return { applied: true, result, preview: await previewAllocation(auth, { entityId, year }) };
}

/**
 * One person's entitlement for the year: an override policy (new, or the existing one updated) and, when the year's
 * credit is already posted, an adjustment for the difference — so used days and history are kept. Needs `confirm`.
 */
export async function setEntitlement(auth, { entityId, year, employeeId, entitlementDays, reason, confirm }, req) {
  const entity = await requireEntityAccess(auth, entityId);
  await checkYear(entity, year);
  const type = await findAnnualType(entity.id);
  if (!type) throw new AppError(409, 'NOT_ALLOCATED', 'Allocate Annual Paid Leave for this entity first.');
  const people = await entityEmployees(auth, entity, yearStart(year), yearEnd(year));
  const person = people.find((p) => Number(p.employee.id) === Number(employeeId));
  if (!person) throw new AppError(404, 'NOT_FOUND', 'Employee not found in this entity.');
  const start = firstDayIn(person.ranges, yearStart(year), yearEnd(year));
  const policy = await resolveLeavePolicy(type.id, employeeId, start);
  const entityPolicy = await findEntityPolicy(type.id, year);
  const credit = await LeaveLedgerEntry.findOne({
    where: { leaveTypeId: type.id, employeeId, entryType: 'ACCRUAL', periodKey: String(year) },
  });
  const t = (await yearTotals(entity.id, [employeeId], year)).get(`${employeeId}|${type.id}`) ?? emptyTotals();
  const change = credit ? round2(yearlyUnits(entitlementDays, start) - Number(credit.units)) : 0;
  const plan = {
    employee: {
      id: Number(person.employee.id),
      employeeCode: person.employee.employeeCode,
      name: person.employee.displayName,
    },
    year,
    current: policy ? Number(policy.entitlementDays) : null,
    entitlementDays,
    creditPosted: Boolean(credit),
    change,
    balanceBefore: t.balance,
    balanceAfter: round2(t.balance + change),
  };
  if (plan.balanceAfter < 0 && !type.allowNegativeBalance) {
    throw new AppError(
      409,
      'NEGATIVE_BALANCE',
      `This would leave ${plan.balanceAfter} days, but ${type.name} does not allow a negative balance.`,
    );
  }
  if (confirm !== true) return { applied: false, plan };

  if (policy?.employeeId && policy.effectiveFrom >= yearStart(year)) {
    await updatePolicy(auth, policy.id, { entitlementDays }, req);
  } else {
    // An override from an earlier year keeps that year's value: it ends on 31 December and a new one starts.
    if (policy?.employeeId) await updatePolicy(auth, policy.id, { effectiveTo: yearEnd(year - 1) }, req);
    await createPolicy(
      auth,
      {
        leaveTypeId: Number(type.id),
        employeeId: Number(employeeId),
        entitlementDays,
        accrualCycle: entityPolicy?.accrualCycle ?? 'YEARLY',
        carryForwardMax: entityPolicy?.carryForwardMax ?? 0,
        effectiveFrom: start,
      },
      req,
    );
  }
  if (change !== 0) {
    await adjust(
      auth,
      { leaveTypeId: Number(type.id), employeeId: Number(employeeId), date: start, units: change, reason },
      req,
    );
  }
  await recordAudit({
    ...auditContext(req),
    action: 'ANNUAL_LEAVE_ENTITLEMENT_SET',
    resourceType: 'employee',
    resourceId: employeeId,
    oldValue: { entitlementDays: plan.current },
    newValue: { year, entitlementDays, adjustment: change },
    reason,
  });
  return { applied: true, plan };
}
