import { Op } from 'sequelize';
import {
  sequelize,
  AttendanceDay,
  AttendanceMonthLock,
  Employee,
  EmployeeEntityAssignment,
  EmployeePayrollProfile,
  EmployeeSalaryAssignment,
  FinalSettlement,
  LeaveRequest,
  LeaveRequestDay,
  PayrollEmployee,
  PayrollLine,
  PayrollRun,
  Payslip,
  SalaryComponent,
  SalaryPayment,
  SalaryHold,
  SalaryStructureComponent,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { getEmployeeScope, isInScope } from '../../services/scope.service.js';
import { AppError } from '../../utils/AppError.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';
import { calculatePayroll, datesBetween } from './payrollEngine.js';
import { activeStatutoryRules, resolvePayrollSetting, resolvePenaltyRule } from './payrollRules.service.js';
import { FormulaError } from './salaryFormula.js';
import { entryLines } from './payrollEntries.service.js';

/** Stage 10C — payroll months (row 150), readiness (row 151), calculation and draft refresh (rows 152–154, 161). */

const END = '9999-12-31';
const lastDay = (month) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
const prevMonth = (month) => {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};

/** The dates of a payroll month: a calendar month, or from the start day of the month before (row 144). */
export function periodFor(month, startDay) {
  if (startDay === 1) return { fromDate: `${month}-01`, toDate: lastDay(month) };
  const pad = (n) => String(n).padStart(2, '0');
  return { fromDate: `${prevMonth(month)}-${pad(startDay)}`, toDate: `${month}-${pad(startDay - 1)}` };
}

const monthsIn = (from, to) => [...new Set(datesBetween(from, to).map((d) => d.slice(0, 7)))];

const presentRun = (r) => ({
  id: Number(r.id),
  entityId: Number(r.entityId),
  periodMonth: r.periodMonth,
  fromDate: r.fromDate,
  toDate: r.toDate,
  status: r.status,
  calculatedAt: r.calculatedAt,
  approvedAt: r.approvedAt,
  lockedAt: r.lockedAt,
  rowVersion: r.rowVersion,
});

async function findRun(auth, id, options = {}) {
  const run = await PayrollRun.findByPk(id, options);
  if (!run) throw new AppError(404, 'NOT_FOUND', 'Payroll month not found.');
  const entity = await requireEntityAccess(auth, run.entityId);
  return { run, entity };
}

/* ---------------- Creating and listing ---------------- */

export async function listRuns(auth, { entityId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const runs = await PayrollRun.findAll({ where: { entityId: entity.id }, order: [['periodMonth', 'DESC']] });
  const totals = await PayrollEmployee.findAll({
    attributes: [
      'runId',
      [sequelize.fn('COUNT', sequelize.col('id')), 'people'],
      [sequelize.fn('SUM', sequelize.col('net_pay')), 'net'],
    ],
    where: { runId: runs.map((r) => r.id) },
    group: ['runId'],
    raw: true,
  });
  const byRun = new Map(totals.map((t) => [Number(t.runId), t]));
  return runs.map((r) => ({
    ...presentRun(r),
    people: Number(byRun.get(Number(r.id))?.people ?? 0),
    netPay: byRun.has(Number(r.id)) ? Number(byRun.get(Number(r.id)).net) : null,
  }));
}

export async function createRun(auth, { entityId, periodMonth }, req) {
  const entity = await requireEntityAccess(auth, entityId);
  const setting = await resolvePayrollSetting(entity.id, lastDay(periodMonth));
  if (!setting) {
    throw new AppError(
      409,
      'NO_PAYROLL_SETTING',
      'Set up the payroll month first (Payroll rules → Payroll month) for this date.',
    );
  }
  const period = periodFor(periodMonth, setting.periodStartDay);
  const run = await sequelize.transaction(async (transaction) => {
    const taken = await PayrollRun.findOne({ where: { entityId: entity.id, periodMonth }, transaction });
    if (taken) throw new AppError(409, 'CONFLICT', `There is already a payroll for ${periodMonth}.`);
    const created = await PayrollRun.create(
      { entityId: entity.id, periodMonth, ...period, status: 'DRAFT' },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'PAYROLL_MONTH_CREATED',
        resourceType: 'payroll_run',
        resourceId: created.id,
        newValue: { entity: entity.code, periodMonth, ...period },
      },
      transaction,
    );
    return created;
  });
  return presentRun(run);
}

/* ---------------- Gathering one person's inputs ---------------- */

export async function loadContext(run, transaction, { leaveOutSettled = true } = {}) {
  const { entityId, fromDate, toDate } = run;
  const setting = await resolvePayrollSetting(entityId, toDate, { transaction });
  const [memberships, components, statutory, locks] = await Promise.all([
    EmployeeEntityAssignment.findAll({
      where: {
        entityId,
        effectiveFrom: { [Op.lte]: toDate },
        [Op.or]: [{ effectiveTo: null }, { effectiveTo: { [Op.gte]: fromDate } }],
      },
      include: [
        {
          model: Employee,
          as: 'employee',
          attributes: ['id', 'displayName', 'employeeCode'],
          // A regular run pays active people only (product owner, 2026-12-02); a full and final settlement
          // (leaveOutSettled false) is for people who left, so it keeps inactive people.
          ...(leaveOutSettled ? { where: { status: 'ACTIVE' } } : {}),
        },
      ],
      transaction,
    }),
    SalaryComponent.findAll({ where: { entityId }, transaction }),
    activeStatutoryRules(entityId, toDate, { transaction }),
    AttendanceMonthLock.findAll({ where: { entityId, periodMonth: monthsIn(fromDate, toDate) }, transaction }),
  ]);
  const months = monthsIn(fromDate, toDate).map((month) => ({
    month,
    status: locks.find((l) => l.periodMonth === month)?.status ?? 'OPEN',
  }));
  const people = new Map();
  for (const m of memberships) {
    const id = Number(m.employeeId);
    const entry = people.get(id) ?? { employee: m.employee, ranges: [] };
    entry.ranges.push([
      m.effectiveFrom > fromDate ? m.effectiveFrom : fromDate,
      (m.effectiveTo ?? END) < toDate ? m.effectiveTo : toDate,
    ]);
    people.set(id, entry);
  }
  // Decision 8: someone whose full and final settlement covers this period is paid by the settlement, not here.
  if (leaveOutSettled) {
    const settled = await FinalSettlement.findAll({
      where: { entityId, status: ['APPROVED', 'PAID'], exitDate: { [Op.between]: [fromDate, toDate] } },
      attributes: ['employeeId'],
      transaction,
    });
    for (const s of settled) people.delete(Number(s.employeeId));
  }
  return {
    setting,
    months,
    people,
    components: new Map(components.map((c) => [Number(c.id), c])),
    statutory: statutory.map((r) => ({
      id: Number(r.id),
      ruleType: r.ruleType,
      name: r.name,
      employeeRate: r.employeeRate,
      employerRate: r.employerRate,
      baseComponentIds: r.baseComponentIds ?? [],
      baseCeiling: r.baseCeiling,
      eligibilityMaxGross: r.eligibilityMaxGross,
      deductionComponentId: r.deductionComponentId,
      employerComponentId: r.employerComponentId,
      slabs: (r.slabs ?? []).map((s) => ({
        fromAmount: s.fromAmount,
        toAmount: s.toAmount,
        amount: s.amount,
        month: s.month,
      })),
    })),
  };
}

async function structureLines(structureId, transaction) {
  const rows = await SalaryStructureComponent.findAll({
    where: { structureId },
    include: [
      { model: SalaryComponent, as: 'component' },
      { model: SalaryComponent, as: 'percentOf', attributes: ['code'] },
    ],
    order: [['sequence', 'ASC']],
    transaction,
  });
  return rows.map((l) => ({
    code: l.component.code,
    componentId: Number(l.componentId),
    name: l.component.name,
    kind: l.component.kind,
    affectedByLop: l.component.affectedByLop,
    calcMethod: l.calcMethod,
    amount: l.amount,
    percent: l.percent,
    percentOfCode: l.percentOf?.code ?? null,
    formula: l.formula,
  }));
}

export async function calculatePerson(run, ctx, employeeId, transaction) {
  const { entityId, fromDate, toDate } = run;
  const person = ctx.people.get(employeeId);
  const employedDates = datesBetween(fromDate, toDate).filter((d) => person.ranges.some(([a, b]) => d >= a && d <= b));
  const [assignments, days, leaveDays, pendingLeave, profile, hold] = await Promise.all([
    EmployeeSalaryAssignment.findAll({
      where: {
        entityId,
        employeeId,
        status: 'APPROVED',
        effectiveFrom: { [Op.lte]: toDate },
        [Op.or]: [{ effectiveTo: null }, { effectiveTo: { [Op.gte]: fromDate } }],
      },
      order: [['effectiveFrom', 'ASC']],
      transaction,
    }),
    AttendanceDay.findAll({
      where: { entityId, employeeId, attendanceDate: { [Op.between]: [fromDate, toDate] } },
      transaction,
    }),
    LeaveRequestDay.findAll({
      where: { employeeId, active: true, leaveDate: { [Op.between]: [fromDate, toDate] } },
      include: [
        { model: LeaveRequest, as: 'request', where: { entityId, status: 'APPROVED', isPaid: false }, attributes: [] },
      ],
      transaction,
    }),
    LeaveRequest.count({
      where: {
        entityId,
        employeeId,
        status: 'PENDING',
        fromDate: { [Op.lte]: toDate },
        toDate: { [Op.gte]: fromDate },
      },
      transaction,
    }),
    EmployeePayrollProfile.findByPk(employeeId, { transaction }),
    SalaryHold.findOne({
      where: { entityId, employeeId, releasedAt: null, fromMonth: { [Op.lte]: run.periodMonth } },
      transaction,
    }),
  ]);

  const segments = [];
  for (const a of assignments) {
    segments.push({
      assignmentId: Number(a.id),
      fromDate: a.effectiveFrom > fromDate ? a.effectiveFrom : fromDate,
      toDate: (a.effectiveTo ?? END) < toDate ? a.effectiveTo : toDate,
      baseAmount: a.baseAmount,
      lines: await structureLines(a.structureId, transaction),
    });
  }
  const unpaidLeave = new Map();
  for (const d of leaveDays) unpaidLeave.set(d.leaveDate, (unpaidLeave.get(d.leaveDate) ?? 0) + Number(d.units));

  const extraLines = await entryLines(run, employeeId, transaction);
  const ruleCache = new Map();
  const penaltyRules = new Map();
  for (const type of ['LATE', 'EARLY', 'SHORT_HOURS']) {
    for (const date of datesBetween(fromDate, toDate)) {
      const key = `${type}|${date}`;
      const day = days.find((d) => d.attendanceDate === date);
      if (!day) continue;
      const minutes = {
        LATE: day.lateApplicableMinutes,
        EARLY: day.earlyApplicableMinutes,
        SHORT_HOURS: day.shortMinutes,
      }[type];
      if (!minutes) continue;
      const rule = await resolvePenaltyRule(entityId, employeeId, type, date, { transaction });
      if (rule && !ruleCache.has(Number(rule.id))) {
        ruleCache.set(Number(rule.id), {
          method: rule.method,
          value: rule.value,
          freeOccurrences: rule.freeOccurrences,
          afterN: rule.afterN,
        });
      }
      penaltyRules.set(key, rule ? ruleCache.get(Number(rule.id)) : null);
    }
  }

  let result;
  try {
    result = calculatePayroll({
      period: { fromDate, toDate, monthNumber: Number(run.periodMonth.slice(5, 7)) },
      setting: ctx.setting,
      segments,
      employedDates,
      days: days.map((d) => ({
        date: d.attendanceDate,
        payableUnits: d.payableUnits,
        statusCode: d.statusCode,
        expectedMinutes: d.expectedMinutes,
        lateMinutes: d.lateApplicableMinutes,
        earlyMinutes: d.earlyApplicableMinutes,
        shortMinutes: d.shortMinutes,
        needsReview: d.needsReview,
      })),
      unpaidLeave,
      penaltyRule: (type, date) => penaltyRules.get(`${type}|${date}`) ?? null,
      statutory: ctx.statutory,
      profile: profile ? profile.get({ plain: true }) : null,
      components: ctx.components,
      extraLines,
    });
  } catch (error) {
    if (!(error instanceof FormulaError)) throw error;
    result = {
      lines: [],
      exceptions: [{ code: 'STRUCTURE_ERROR', blocking: true, message: error.message }],
      totals: { gross: 0, deductions: 0, employer: 0, net: 0, rounding: 0 },
      periodDays: datesBetween(fromDate, toDate).length,
      payableDays: 0,
      lopDays: 0,
      snapshot: {},
    };
  }
  if (pendingLeave) {
    result.exceptions.push({
      code: 'PENDING_LEAVE',
      blocking: false,
      message: `${pendingLeave} leave request(s) in this period are still waiting for a decision.`,
    });
  }
  if (hold) {
    result.exceptions.push({ code: 'ON_HOLD', blocking: false, message: `Salary on hold: ${hold.reason}` });
  }
  return { ...result, onHold: Boolean(hold), salaryAssignmentId: segments.at(-1)?.assignmentId ?? null };
}

/* ---------------- Readiness and calculation ---------------- */

function runChecks(ctx) {
  const checks = [];
  if (!ctx.setting) {
    checks.push({ code: 'NO_PAYROLL_SETTING', blocking: true, message: 'No payroll setting covers this month.' });
  }
  for (const m of ctx.months) {
    if (m.status !== 'LOCKED') {
      checks.push({
        code: 'ATTENDANCE_NOT_LOCKED',
        blocking: true,
        message: `Attendance for ${m.month} is ${m.status === 'APPROVED' ? 'approved but not locked' : 'not approved yet'}. Payroll can be previewed, but only locked attendance can be approved.`,
        month: m.month,
      });
    }
  }
  return checks;
}

/** Row 151: what is missing before this payroll can be finalised, for the month and per person. Nothing is saved. */
export async function readiness(auth, runId) {
  const { run } = await findRun(auth, runId);
  const ctx = await loadContext(run);
  const checks = runChecks(ctx);
  const people = [];
  if (ctx.setting) {
    const scope = await getEmployeeScope(auth);
    for (const [employeeId, person] of ctx.people) {
      if (!isInScope(scope, employeeId)) continue;
      const result = await calculatePerson(run, ctx, employeeId);
      people.push({
        employee: {
          id: employeeId,
          displayName: person.employee.displayName,
          employeeCode: person.employee.employeeCode,
        },
        exceptions: result.exceptions,
        ready: !result.exceptions.some((e) => e.blocking),
      });
    }
  }
  people.sort((a, b) => a.employee.displayName.localeCompare(b.employee.displayName));
  return {
    run: presentRun(run),
    checks,
    people,
    summary: {
      people: people.length,
      ready: people.filter((p) => p.ready).length,
      blocked: people.filter((p) => !p.ready).length,
    },
  };
}

/**
 * Calculates (or recalculates) the whole draft payroll. Previous draft results are replaced, never added to
 * (rows 153, 161); an approved or locked payroll is never recalculated.
 */
export async function calculateRun(auth, runId, req) {
  const { run, entity } = await findRun(auth, runId);
  if (run.status !== 'DRAFT') {
    throw new AppError(409, 'WRONG_STATE', 'Only a draft payroll can be calculated. Reopen it first.');
  }
  return sequelize.transaction(async (transaction) => {
    const locked = await PayrollRun.findByPk(run.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (locked.status !== 'DRAFT') throw new AppError(409, 'WRONG_STATE', 'Only a draft payroll can be calculated.');
    const ctx = await loadContext(locked, transaction);
    if (!ctx.setting) throw new AppError(409, 'NO_PAYROLL_SETTING', 'No payroll setting covers this month.');
    // Each person keeps their row (payslips and payments point to it); only its results and lines are replaced.
    const old = await PayrollEmployee.findAll({ where: { runId: locked.id }, transaction });
    const oldBy = new Map(old.map((o) => [Number(o.employeeId), o]));
    await PayrollLine.destroy({ where: { payrollEmployeeId: old.map((o) => o.id) }, transaction });
    const gone = old.filter((o) => !ctx.people.has(Number(o.employeeId))).map((o) => o.id);
    if (gone.length) {
      await SalaryPayment.destroy({ where: { payrollEmployeeId: gone }, transaction });
      const kept = new Set(
        (
          await Payslip.findAll({ where: { payrollEmployeeId: gone }, attributes: ['payrollEmployeeId'], transaction })
        ).map((p) => Number(p.payrollEmployeeId)),
      );
      await PayrollEmployee.destroy({ where: { id: gone.filter((id) => !kept.has(Number(id))) }, transaction });
      await PayrollEmployee.update(
        {
          gross: 0,
          totalDeductions: 0,
          employerContributions: 0,
          netPay: 0,
          exceptionsJson: [{ code: 'NOT_IN_PAYROLL', blocking: true, message: 'No longer in this payroll.' }],
        },
        { where: { id: [...kept] }, transaction },
      );
    }
    const now = new Date();
    let people = 0;
    let blocked = 0;
    for (const employeeId of ctx.people.keys()) {
      const r = await calculatePerson(locked, ctx, employeeId, transaction);
      const values = {
        runId: locked.id,
        employeeId,
        salaryAssignmentId: r.salaryAssignmentId,
        periodDays: r.periodDays,
        payableDays: r.payableDays,
        lopDays: r.lopDays,
        gross: r.totals.gross,
        totalDeductions: r.totals.deductions,
        employerContributions: r.totals.employer,
        netPay: r.totals.net,
        onHold: r.onHold,
        exceptionsJson: r.exceptions.length ? r.exceptions : null,
        snapshotJson: r.snapshot,
        calculatedAt: now,
      };
      const existing = oldBy.get(Number(employeeId));
      const row = existing
        ? await existing.update(values, { transaction })
        : await PayrollEmployee.create(values, { transaction });
      if (r.lines.length) {
        await PayrollLine.bulkCreate(
          r.lines.map((l) => ({
            payrollEmployeeId: row.id,
            componentId: l.componentId,
            lineType: l.lineType,
            sourceType: l.sourceType,
            sourceRef: l.sourceRef,
            label: l.label.slice(0, 150),
            amount: l.amount,
            basisJson: l.basis,
          })),
          { transaction },
        );
      }
      people += 1;
      if (r.exceptions.some((e) => e.blocking)) blocked += 1;
    }
    await locked.update({ calculatedAt: now, rowVersion: locked.rowVersion + 1 }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'PAYROLL_CALCULATED',
        resourceType: 'payroll_run',
        resourceId: locked.id,
        // Counts only: amounts stay out of the audit log.
        newValue: { entity: entity.code, periodMonth: locked.periodMonth, people, withExceptions: blocked },
      },
      transaction,
    );
    return { ...presentRun(locked), people, withExceptions: blocked, checks: runChecks(ctx) };
  });
}

/* ---------------- Viewing ---------------- */

const person = (e) => ({ id: Number(e.id), displayName: e.displayName, employeeCode: e.employeeCode });

export async function getRun(auth, runId) {
  const { run, entity } = await findRun(auth, runId);
  const scope = await getEmployeeScope(auth);
  const rows = await PayrollEmployee.findAll({
    where: { runId: run.id, ...(scope.all ? {} : { employeeId: scope.employeeIds }) },
    include: [{ model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] }],
  });
  const employees = rows
    .map((r) => ({
      id: Number(r.id),
      employee: person(r.employee),
      periodDays: r.periodDays,
      payableDays: r.payableDays,
      lopDays: r.lopDays,
      gross: r.gross,
      totalDeductions: r.totalDeductions,
      employerContributions: r.employerContributions,
      netPay: r.netPay,
      onHold: r.onHold,
      exceptions: r.exceptionsJson ?? [],
    }))
    .sort((a, b) => a.employee.displayName.localeCompare(b.employee.displayName));
  const total = (field) => Math.round(employees.reduce((s, e) => s + e[field], 0) * 100) / 100;
  return {
    run: presentRun(run),
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    employees,
    totals: {
      people: employees.length,
      gross: total('gross'),
      deductions: total('totalDeductions'),
      employer: total('employerContributions'),
      net: total('netPay'),
      withExceptions: employees.filter((e) => e.exceptions.some((x) => x.blocking)).length,
    },
  };
}

export async function getRunEmployee(auth, runId, employeeId) {
  const { run } = await findRun(auth, runId);
  const scope = await getEmployeeScope(auth);
  if (!isInScope(scope, employeeId)) throw new AppError(404, 'NOT_FOUND', 'Not in this payroll.');
  const row = await PayrollEmployee.findOne({
    where: { runId: run.id, employeeId },
    include: [
      { model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] },
      { model: PayrollLine, as: 'lines', include: [{ model: SalaryComponent, as: 'component', attributes: ['code'] }] },
    ],
  });
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Not in this payroll.');
  const order = { EARNING: 0, DEDUCTION: 1, EMPLOYER: 2 };
  return {
    run: presentRun(run),
    employee: person(row.employee),
    periodDays: row.periodDays,
    payableDays: row.payableDays,
    lopDays: row.lopDays,
    gross: row.gross,
    totalDeductions: row.totalDeductions,
    employerContributions: row.employerContributions,
    netPay: row.netPay,
    onHold: row.onHold,
    exceptions: row.exceptionsJson ?? [],
    snapshot: {
      divisor: row.snapshotJson.divisor,
      divisorMethod: row.snapshotJson.divisorMethod,
      dailyRate: row.snapshotJson.dailyRate,
      rounding: row.snapshotJson.rounding,
    },
    lines: row.lines
      .map((l) => ({
        id: Number(l.id),
        lineType: l.lineType,
        sourceType: l.sourceType,
        code: l.component?.code ?? null,
        label: l.label,
        amount: l.amount,
        basis: l.basisJson,
      }))
      .sort((a, b) => order[a.lineType] - order[b.lineType] || a.id - b.id),
    calculatedAt: row.calculatedAt,
  };
}
