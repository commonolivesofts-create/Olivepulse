import { Op } from 'sequelize';
import {
  sequelize,
  AttendanceMonthLock,
  Employee,
  EmployeeLoan,
  EmployeePenalty,
  PayrollAdjustment,
  PayrollEmployee,
  PayrollLine,
  PayrollRun,
  Payslip,
  SalaryComponent,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { getEmployeeScope, isInScope } from '../../services/scope.service.js';
import { AppError } from '../../utils/AppError.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';
import { datesBetween } from './payrollEngine.js';

/**
 * Stage 10E — payroll preview and comparison (row 158), approval (row 159), lock and controlled reopening
 * (row 160) and the payroll and deduction register (row 162).
 */

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const person = (e) => ({ id: Number(e.id), displayName: e.displayName, employeeCode: e.employeeCode });
const monthsIn = (from, to) => [...new Set(datesBetween(from, to).map((d) => d.slice(0, 7)))];

async function findRun(auth, id, options = {}) {
  const run = await PayrollRun.findByPk(id, options);
  if (!run) throw new AppError(404, 'NOT_FOUND', 'Payroll month not found.');
  const entity = await requireEntityAccess(auth, run.entityId);
  return { run, entity };
}

async function audit(req, action, run, entity, newValue, reason, transaction) {
  await recordAudit(
    {
      ...auditContext(req),
      action,
      resourceType: 'payroll_run',
      resourceId: run.id,
      newValue: { entity: entity.code, periodMonth: run.periodMonth, ...newValue },
      reason: reason ?? null,
    },
    transaction,
  );
}

/* ---------------- Comparison with the previous month (row 158) ---------------- */

export async function compareRun(auth, runId) {
  const { run } = await findRun(auth, runId);
  const previous = await PayrollRun.findOne({
    where: { entityId: run.entityId, periodMonth: { [Op.lt]: run.periodMonth } },
    order: [['periodMonth', 'DESC']],
  });
  const scope = await getEmployeeScope(auth);
  const load = (r) =>
    r
      ? PayrollEmployee.findAll({
          where: { runId: r.id, ...(scope.all ? {} : { employeeId: scope.employeeIds }) },
          include: [{ model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] }],
        })
      : [];
  const [now, before] = await Promise.all([load(run), load(previous)]);
  const prevBy = new Map(before.map((p) => [Number(p.employeeId), p]));
  const rows = now.map((p) => {
    const old = prevBy.get(Number(p.employeeId));
    prevBy.delete(Number(p.employeeId));
    const diff = old ? round2(p.netPay - old.netPay) : null;
    return {
      employee: person(p.employee),
      gross: p.gross,
      netPay: p.netPay,
      previousGross: old?.gross ?? null,
      previousNet: old?.netPay ?? null,
      netDifference: diff,
      netChangePercent: old?.netPay ? round2((diff / old.netPay) * 100) : null,
      note: old ? null : 'New this month',
    };
  });
  for (const old of prevBy.values()) {
    rows.push({
      employee: person(old.employee),
      gross: null,
      netPay: null,
      previousGross: old.gross,
      previousNet: old.netPay,
      netDifference: round2(-old.netPay),
      netChangePercent: -100,
      note: 'Not in this month',
    });
  }
  rows.sort((a, b) => Math.abs(b.netDifference ?? 0) - Math.abs(a.netDifference ?? 0));
  const sum = (list, f) => round2(list.reduce((s, p) => s + p[f], 0));
  return {
    previousMonth: previous?.periodMonth ?? null,
    totals: {
      net: sum(now, 'netPay'),
      previousNet: previous ? sum(before, 'netPay') : null,
      gross: sum(now, 'gross'),
      previousGross: previous ? sum(before, 'gross') : null,
    },
    rows,
  };
}

/* ---------------- Approve, lock, reopen (rows 159, 160) ---------------- */

async function blockers(run, transaction) {
  const problems = [];
  if (!run.calculatedAt) problems.push('Calculate the payroll first.');
  const months = monthsIn(run.fromDate, run.toDate);
  const locks = await AttendanceMonthLock.findAll({
    where: { entityId: run.entityId, periodMonth: months },
    transaction,
  });
  for (const month of months) {
    if (locks.find((l) => l.periodMonth === month)?.status !== 'LOCKED') {
      problems.push(`Attendance for ${month} is not locked.`);
    }
  }
  const rows = await PayrollEmployee.findAll({
    where: { runId: run.id },
    include: [{ model: Employee, as: 'employee', attributes: ['displayName'] }],
    transaction,
  });
  const blocked = rows.filter((r) => (r.exceptionsJson ?? []).some((e) => e.blocking));
  if (blocked.length) {
    const names = blocked
      .slice(0, 5)
      .map((r) => r.employee.displayName)
      .join(', ');
    problems.push(
      `${blocked.length} ${blocked.length === 1 ? 'person has' : 'people have'} unresolved exceptions: ${names}${blocked.length > 5 ? ' …' : ''}.`,
    );
  }
  if (!rows.length && run.calculatedAt) problems.push('Nobody is in this payroll.');
  return problems;
}

export async function approveRun(auth, runId, { rowVersion, remark }, req) {
  return sequelize.transaction(async (transaction) => {
    const { run, entity } = await findRun(auth, runId, { transaction, lock: transaction.LOCK.UPDATE });
    if (run.status !== 'DRAFT') throw new AppError(409, 'WRONG_STATE', 'Only a draft payroll can be approved.');
    if (rowVersion !== run.rowVersion) {
      throw new AppError(409, 'STALE', 'The payroll was recalculated since you opened it. Review it again.');
    }
    const problems = await blockers(run, transaction);
    if (problems.length) {
      throw new AppError(
        409,
        'NOT_READY',
        `This payroll cannot be approved yet: ${problems.join(' ')}`,
        problems.map((m) => ({ field: 'run', message: m })),
      );
    }
    await run.update(
      { status: 'APPROVED', approvedByUserId: auth.user.id, approvedAt: new Date(), rowVersion: run.rowVersion + 1 },
      { transaction },
    );
    await audit(req, 'PAYROLL_APPROVED', run, entity, {}, remark, transaction);
    return { id: Number(run.id), status: run.status };
  });
}

/** Source references of the entries charged in a run, by kind (P = penalty, A = adjustment, L = loan). */
async function chargedSources(runId, transaction) {
  const lines = await PayrollLine.findAll({
    attributes: ['sourceType', 'sourceRef'],
    where: { sourceType: ['PENALTY', 'ADJUSTMENT', 'LOAN'] },
    include: [{ model: PayrollEmployee, as: 'payrollEmployee', attributes: [], required: true, where: { runId } }],
    transaction,
  });
  const ids = (type) => lines.filter((l) => l.sourceType === type).map((l) => Number(l.sourceRef.slice(2)));
  return { penalties: ids('PENALTY'), adjustments: ids('ADJUSTMENT'), loans: ids('LOAN') };
}

/** Recovered instalments per loan, in locked payrolls. */
async function recoveredByLoan(loanIds, transaction) {
  if (!loanIds.length) return new Map();
  const rows = await PayrollLine.findAll({
    attributes: ['sourceRef', [sequelize.fn('SUM', sequelize.col('amount')), 'total']],
    where: { sourceType: 'LOAN', sourceRef: loanIds.map((id) => `L:${id}`) },
    include: [
      {
        model: PayrollEmployee,
        as: 'payrollEmployee',
        attributes: [],
        required: true,
        include: [{ model: PayrollRun, as: 'run', attributes: [], required: true, where: { status: 'LOCKED' } }],
      },
    ],
    group: ['sourceRef'],
    raw: true,
    transaction,
  });
  return new Map(rows.map((r) => [Number(r.sourceRef.slice(2)), Number(r.total)]));
}

/**
 * APPROVED → LOCKED: final. The penalties and adjustments it charged are marked with this run, so they are never
 * charged again; loans that are now fully recovered are closed.
 */
export async function lockRun(auth, runId, { remark }, req) {
  return sequelize.transaction(async (transaction) => {
    const { run, entity } = await findRun(auth, runId, { transaction, lock: transaction.LOCK.UPDATE });
    if (run.status !== 'APPROVED') throw new AppError(409, 'WRONG_STATE', 'Approve the payroll before locking it.');
    const sources = await chargedSources(run.id, transaction);
    const taken = await EmployeePenalty.count({
      where: { id: sources.penalties, chargedRunId: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: run.id }] } },
      transaction,
    });
    const takenAdj = await PayrollAdjustment.count({
      where: { id: sources.adjustments, chargedRunId: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: run.id }] } },
      transaction,
    });
    if (taken || takenAdj) {
      throw new AppError(
        409,
        'ALREADY_CHARGED',
        'Some penalties or adjustments were already paid in another locked payroll. Reopen this one and recalculate it.',
      );
    }
    await EmployeePenalty.update({ chargedRunId: run.id }, { where: { id: sources.penalties }, transaction });
    await PayrollAdjustment.update({ chargedRunId: run.id }, { where: { id: sources.adjustments }, transaction });
    await run.update(
      { status: 'LOCKED', lockedByUserId: auth.user.id, lockedAt: new Date(), rowVersion: run.rowVersion + 1 },
      { transaction },
    );
    const loans = await EmployeeLoan.findAll({ where: { id: sources.loans, status: 'ACTIVE' }, transaction });
    const recovered = await recoveredByLoan(
      loans.map((l) => Number(l.id)),
      transaction,
    );
    const closed = [];
    for (const loan of loans) {
      if ((recovered.get(Number(loan.id)) ?? 0) >= loan.principal - 0.005) {
        await loan.update({ status: 'CLOSED' }, { transaction });
        closed.push(Number(loan.id));
      }
    }
    await audit(
      req,
      'PAYROLL_LOCKED',
      run,
      entity,
      { penalties: sources.penalties.length, adjustments: sources.adjustments.length, loansClosed: closed.length },
      remark,
      transaction,
    );
    return { id: Number(run.id), status: run.status, loansClosed: closed.length };
  });
}

/**
 * APPROVED / LOCKED → DRAFT with a reason (row 160: controlled reopening). Charged entries are released again and
 * loans closed by this payroll are reopened; the draft must then be recalculated and approved again.
 */
export async function reopenRun(auth, runId, { reason }, req) {
  return sequelize.transaction(async (transaction) => {
    const { run, entity } = await findRun(auth, runId, { transaction, lock: transaction.LOCK.UPDATE });
    if (run.status === 'DRAFT') throw new AppError(409, 'WRONG_STATE', 'This payroll is already a draft.');
    const later = await PayrollRun.findOne({
      where: { entityId: run.entityId, periodMonth: { [Op.gt]: run.periodMonth }, status: 'LOCKED' },
      transaction,
    });
    if (run.status === 'LOCKED' && later) {
      throw new AppError(409, 'LATER_LOCKED', `The payroll for ${later.periodMonth} is locked; reopen that one first.`);
    }
    const before = run.status;
    // Published payslips no longer match a payroll that will change: withdraw them (row 164, audited here).
    const rows = await PayrollEmployee.findAll({ where: { runId: run.id }, attributes: ['id'], transaction });
    const [withdrawn] = await Payslip.update(
      {
        status: 'WITHDRAWN',
        withdrawnByUserId: auth.user.id,
        withdrawnAt: new Date(),
        withdrawReason: `Payroll reopened: ${reason}`.slice(0, 500),
      },
      { where: { payrollEmployeeId: rows.map((r) => r.id), status: 'PUBLISHED' }, transaction },
    );
    if (before === 'LOCKED') {
      const sources = await chargedSources(run.id, transaction);
      await EmployeePenalty.update({ chargedRunId: null }, { where: { chargedRunId: run.id }, transaction });
      await PayrollAdjustment.update({ chargedRunId: null }, { where: { chargedRunId: run.id }, transaction });
      await EmployeeLoan.update({ status: 'ACTIVE' }, { where: { id: sources.loans, status: 'CLOSED' }, transaction });
    }
    await run.update(
      {
        status: 'DRAFT',
        reopenReason: reason,
        reopenedByUserId: auth.user.id,
        reopenedAt: new Date(),
        approvedByUserId: null,
        approvedAt: null,
        lockedByUserId: null,
        lockedAt: null,
        rowVersion: run.rowVersion + 1,
      },
      { transaction },
    );
    await audit(
      req,
      'PAYROLL_REOPENED',
      run,
      entity,
      { from: before, payslipsWithdrawn: withdrawn },
      reason,
      transaction,
    );
    return { id: Number(run.id), status: run.status };
  });
}

/* ---------------- Payroll and deduction register (row 162) ---------------- */

const BASE_COLUMNS = [
  ['employeeCode', 'Code'],
  ['employeeName', 'Name'],
  ['periodDays', 'Days in period'],
  ['payableDays', 'Payable days'],
  ['lopDays', 'Loss of pay days'],
];
const END_COLUMNS = [
  ['gross', 'Gross'],
  ['totalDeductions', 'Total deductions'],
  ['netPay', 'Net pay'],
  ['employerContributions', 'Employer contributions'],
  ['onHold', 'On hold'],
  ['status', 'Status'],
];

/** One row per person, one column per earning / deduction / contribution that occurs in the month. */
export async function register(auth, runId) {
  const { run, entity } = await findRun(auth, runId);
  const scope = await getEmployeeScope(auth);
  const rows = await PayrollEmployee.findAll({
    where: { runId: run.id },
    include: [
      { model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] },
      { model: PayrollLine, as: 'lines', include: [{ model: SalaryComponent, as: 'component', attributes: ['code'] }] },
    ],
  });
  const visible = rows.filter((r) => isInScope(scope, r.employeeId));
  const columns = new Map();
  const keyOf = (l) => {
    const name =
      l.component?.code ?? (l.sourceType === 'LOP' || l.sourceType === 'ATTENDANCE_PENALTY' ? l.sourceRef : l.label);
    return `${l.lineType}:${name}`;
  };
  const prefix = { EARNING: '', DEDUCTION: 'Ded. ', EMPLOYER: 'Empr. ' };
  const order = { EARNING: 0, DEDUCTION: 1, EMPLOYER: 2 };
  for (const r of visible) {
    for (const l of r.lines) {
      const key = keyOf(l);
      if (!columns.has(key)) {
        const label = l.component?.code ?? l.label.replace(/\s*\(.*\)$/, '');
        columns.set(key, { key, header: `${prefix[l.lineType]}${label}`, order: order[l.lineType] });
      }
    }
  }
  const lineColumns = [...columns.values()].sort((a, b) => a.order - b.order || a.header.localeCompare(b.header));
  const data = visible
    .map((r) => {
      const row = {
        employeeCode: r.employee.employeeCode,
        employeeName: r.employee.displayName,
        periodDays: r.periodDays,
        payableDays: r.payableDays,
        lopDays: r.lopDays,
        gross: r.gross,
        totalDeductions: r.totalDeductions,
        netPay: r.netPay,
        employerContributions: r.employerContributions,
        onHold: r.onHold ? 'Yes' : 'No',
        status: (r.exceptionsJson ?? []).some((e) => e.blocking) ? 'Exceptions' : 'OK',
      };
      for (const c of lineColumns) row[c.key] = 0;
      for (const l of r.lines) row[keyOf(l)] = round2(row[keyOf(l)] + l.amount);
      return row;
    })
    .sort((a, b) => a.employeeName.localeCompare(b.employeeName));
  return {
    run: { id: Number(run.id), periodMonth: run.periodMonth, status: run.status },
    entity: { code: entity.code, name: entity.name },
    columns: [...BASE_COLUMNS, ...lineColumns.map((c) => [c.key, c.header]), ...END_COLUMNS],
    rows: data,
  };
}
