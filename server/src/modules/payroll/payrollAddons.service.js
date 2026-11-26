import { createHash } from 'node:crypto';
import ExcelJS from 'exceljs';
import {
  sequelize,
  BankPaymentExport,
  Employee,
  EmployeeLoan,
  EmployeePayrollProfile,
  FinalSettlement,
  LeaveLedgerEntry,
  LeaveType,
  PayrollAdjustment,
  PayrollEmployee,
  PayrollLine,
  PayrollQuery,
  PayrollQueryAttachment,
  PayrollRun,
  Payslip,
  SalaryPayment,
  User,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { checkFile } from '../../services/attachments/fileTypes.js';
import { removeFile, saveFile } from '../../services/attachments/storage.js';
import { getEmployeeScope, isInScope } from '../../services/scope.service.js';
import { decryptPayrollSecret } from '../../services/secretBox.js';
import { AppError } from '../../utils/AppError.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';
import { yearTotals } from '../leave/leaveBalances.service.js';
import { recovered } from './payrollEntries.service.js';
import { calculatePerson, loadContext, periodFor } from './payrollRuns.service.js';
import { resolvePayrollSetting } from './payrollRules.service.js';
import { calculateStructure } from './salaryFormula.js';
import { requireEmployee } from './salaries.service.js';

/**
 * Stage 10G — payroll queries (row 139), bank payment export (row 166), payment reconciliation (row 167) and full
 * and final settlement (row 168, decisions 6–8).
 */

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const notFound = (what = 'Not found.') => new AppError(404, 'NOT_FOUND', what);
const invalid = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);
const person = (e) => (e ? { id: Number(e.id), displayName: e.displayName, employeeCode: e.employeeCode } : null);
const audit = (req, action, resourceType, resourceId, newValue, reason, transaction) =>
  recordAudit(
    { ...auditContext(req), action, resourceType, resourceId, newValue, reason: reason ?? null },
    transaction,
  );

async function findRun(auth, id) {
  const run = await PayrollRun.findByPk(id);
  if (!run) throw notFound('Payroll month not found.');
  const entity = await requireEntityAccess(auth, run.entityId);
  return { run, entity };
}

/* ======================= Payroll queries (row 139) ======================= */

const presentQuery = (q, auth) => ({
  id: Number(q.id),
  employee: person(q.employee),
  periodMonth: q.payrollEmployee?.run?.periodMonth ?? null,
  payrollEmployeeId: Number(q.payrollEmployeeId),
  payrollLineId: q.payrollLineId ? Number(q.payrollLineId) : null,
  issueType: q.issueType,
  description: q.description,
  status: q.status,
  response: q.response,
  adjustmentId: q.adjustmentId ? Number(q.adjustmentId) : null,
  respondedBy: person(q.respondedBy?.employee),
  respondedAt: q.respondedAt,
  createdAt: q.createdAt,
  isSelf: auth ? Number(q.employeeId) === Number(auth.employee.id) : false,
  attachments: (q.attachments ?? [])
    .filter((a) => !a.deletedAt)
    .map((a) => ({ id: Number(a.id), originalName: a.originalName, byteSize: a.byteSize, createdAt: a.createdAt })),
});
const queryInclude = () => [
  { model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] },
  {
    model: PayrollEmployee,
    as: 'payrollEmployee',
    attributes: ['id', 'runId'],
    include: [{ model: PayrollRun, as: 'run', attributes: ['periodMonth'] }],
  },
  {
    model: User,
    as: 'respondedBy',
    attributes: ['id'],
    include: [{ model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] }],
  },
  { model: PayrollQueryAttachment, as: 'attachments' },
];

/** An employee asks about one of their published months, or one item on it. */
export async function raiseQuery(auth, body, req) {
  const row = await PayrollEmployee.findOne({
    where: { id: body.payrollEmployeeId, employeeId: auth.employee.id },
    include: [
      { model: PayrollRun, as: 'run' },
      { model: Payslip, as: 'payslips', where: { status: 'PUBLISHED' }, required: true },
    ],
  });
  if (!row) throw notFound('Payroll month not found.');
  if (body.payrollLineId) {
    const line = await PayrollLine.findOne({ where: { id: body.payrollLineId, payrollEmployeeId: row.id } });
    if (!line) throw invalid('payrollLineId', 'Choose an item of this month.');
  }
  const id = await sequelize.transaction(async (transaction) => {
    const q = await PayrollQuery.create(
      {
        employeeId: auth.employee.id,
        entityId: row.run.entityId,
        payrollEmployeeId: row.id,
        payrollLineId: body.payrollLineId ?? null,
        issueType: body.issueType,
        description: body.description,
        status: 'OPEN',
      },
      { transaction },
    );
    await audit(
      req,
      'PAYROLL_QUERY_RAISED',
      'payroll_query',
      q.id,
      { periodMonth: row.run.periodMonth, issueType: body.issueType },
      null,
      transaction,
    );
    return q.id;
  });
  return presentQuery(await PayrollQuery.findByPk(id, { include: queryInclude() }), auth);
}

export async function myQueries(auth) {
  const rows = await PayrollQuery.findAll({
    where: { employeeId: auth.employee.id },
    include: queryInclude(),
    order: [['createdAt', 'DESC']],
  });
  return rows.map((q) => presentQuery(q, auth));
}

export async function listQueries(auth, { entityId, status }) {
  const entity = await requireEntityAccess(auth, entityId);
  const scope = await getEmployeeScope(auth);
  const rows = await PayrollQuery.findAll({
    where: {
      entityId: entity.id,
      ...(status ? { status } : {}),
      ...(scope.all ? {} : { employeeId: scope.employeeIds }),
    },
    include: queryInclude(),
    order: [['createdAt', 'DESC']],
    limit: 500,
  });
  return rows.map((q) => presentQuery(q, auth));
}

/** Payroll answers. A change to pay is never made here: link the approved adjustment that makes it (row 139). */
export async function respondQuery(auth, id, { status, response, adjustmentId }, req) {
  return sequelize.transaction(async (transaction) => {
    const q = await PayrollQuery.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!q) throw notFound('Query not found.');
    await requireEmployee(auth, q.entityId, q.employeeId, transaction);
    if (Number(q.employeeId) === Number(auth.employee.id)) {
      throw new AppError(403, 'SELF_APPROVAL', 'Someone else answers your own payroll query.');
    }
    if (['RESOLVED', 'REJECTED'].includes(q.status)) throw new AppError(409, 'WRONG_STATE', 'This query is closed.');
    if (['RESOLVED', 'REJECTED'].includes(status) && !response) throw invalid('response', 'Write the answer.');
    if (adjustmentId) {
      const adjustment = await PayrollAdjustment.findOne({
        where: { id: adjustmentId, employeeId: q.employeeId, entityId: q.entityId },
        transaction,
      });
      if (!adjustment) throw invalid('adjustmentId', 'Choose an adjustment of this person.');
    }
    await q.update(
      {
        status,
        response: response ?? q.response,
        adjustmentId: adjustmentId ?? q.adjustmentId,
        respondedByUserId: auth.user.id,
        respondedAt: new Date(),
      },
      { transaction },
    );
    await audit(
      req,
      'PAYROLL_QUERY_ANSWERED',
      'payroll_query',
      q.id,
      { status, adjustmentId: adjustmentId ?? null },
      null,
      transaction,
    );
    return presentQuery(await PayrollQuery.findByPk(q.id, { include: queryInclude(), transaction }), auth);
  });
}

async function visibleQuery(auth, id) {
  const q = await PayrollQuery.findByPk(id);
  if (!q) throw notFound('Query not found.');
  if (Number(q.employeeId) === Number(auth.employee.id)) return q;
  if (!auth.permissions.has('payroll_queries.respond')) throw notFound('Query not found.');
  await requireEntityAccess(auth, q.entityId);
  if (!isInScope(await getEmployeeScope(auth), q.employeeId)) throw notFound('Query not found.');
  return q;
}

export async function addQueryFile(auth, id, upload, req) {
  const q = await visibleQuery(auth, id);
  if (Number(q.employeeId) !== Number(auth.employee.id) || q.status !== 'OPEN') {
    throw new AppError(409, 'WRONG_STATE', 'Files can be added by the person who asked, while the query is open.');
  }
  const { mimeType, name } = await checkFile(upload.buffer, upload.originalname);
  const stored = await saveFile(upload.buffer);
  try {
    await sequelize.transaction(async (transaction) => {
      await PayrollQueryAttachment.create(
        {
          queryId: q.id,
          uploadedByUserId: auth.user.id,
          storageKey: stored.storageKey,
          originalName: name,
          mimeType,
          byteSize: upload.buffer.length,
          checksum: stored.checksum,
        },
        { transaction },
      );
      await audit(req, 'PAYROLL_QUERY_FILE_ADDED', 'payroll_query', q.id, { file: name }, null, transaction);
    });
  } catch (error) {
    await removeFile(stored.storageKey).catch(() => {});
    throw error;
  }
  return presentQuery(await PayrollQuery.findByPk(q.id, { include: queryInclude() }), auth);
}

export async function findQueryFile(auth, id, fileId) {
  const q = await visibleQuery(auth, id);
  const file = await PayrollQueryAttachment.findOne({ where: { id: fileId, queryId: q.id, deletedAt: null } });
  if (!file) throw notFound('File not found.');
  return file;
}

/* ======================= Bank payment export (row 166, decision 5) ======================= */

const BANK_COLUMNS = [
  ['name', 'Account holder'],
  ['employeeCode', 'Employee code'],
  ['accountNumber', 'Account number'],
  ['ifsc', 'IFSC'],
  ['bank', 'Bank'],
  ['amount', 'Amount'],
  ['reference', 'Reference'],
];

/** Who can be paid from a locked payroll: not on hold, net above 0, not already paid, with bank details. */
async function bankRows(auth, run) {
  const scope = await getEmployeeScope(auth);
  const rows = await PayrollEmployee.findAll({
    where: { runId: run.id, ...(scope.all ? {} : { employeeId: scope.employeeIds }) },
    include: [
      { model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] },
      { model: SalaryPayment, as: 'payment' },
    ],
    order: [['employeeId', 'ASC']],
  });
  const profiles = new Map(
    (await EmployeePayrollProfile.findAll({ where: { employeeId: rows.map((r) => r.employeeId) } })).map((p) => [
      Number(p.employeeId),
      p,
    ]),
  );
  const lines = [];
  const skipped = [];
  for (const r of rows) {
    const who = person(r.employee);
    const skip = (reason) => skipped.push({ employee: who, reason });
    if (r.onHold) skip('Salary on hold.');
    else if (r.netPay <= 0) skip('Nothing to pay.');
    else if (r.payment?.status === 'PAID') skip('Already marked as paid.');
    else if (r.payment?.status === 'ON_HOLD') skip('Payment on hold.');
    else {
      const p = profiles.get(Number(r.employeeId));
      const account = p?.bankAccountEnc ? decryptPayrollSecret(p.bankAccountEnc) : null;
      if (!account || !p?.ifsc)
        skip(p?.bankAccountEnc && !account ? 'Bank account cannot be read (key changed).' : 'No bank account or IFSC.');
      else {
        lines.push({
          name: p.accountHolder || r.employee.displayName,
          employeeCode: r.employee.employeeCode,
          accountNumber: account,
          ifsc: p.ifsc,
          bank: p.bankName ?? '',
          amount: r.netPay,
          reference: `SAL-${run.periodMonth}-${r.employee.employeeCode}`.slice(0, 30),
        });
      }
    }
  }
  return { lines, skipped };
}

async function bankFile(format, lines, run) {
  if (format === 'CSV') {
    const esc = (v) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const text = [
      BANK_COLUMNS.map(([, h]) => h),
      ...lines.map((l) => BANK_COLUMNS.map(([k]) => (k === 'amount' ? l[k].toFixed(2) : l[k]))),
    ]
      .map((row) => row.map(esc).join(','))
      .join('\r\n');
    return Buffer.from(`${text}\r\n`, 'utf8');
  }
  const book = new ExcelJS.Workbook();
  book.creator = 'OlivePulse';
  // A fixed date keeps the file identical when it is made again, so its checksum can be compared.
  book.created = new Date(`${run.toDate}T00:00:00Z`);
  book.modified = book.created;
  const sheet = book.addWorksheet('Salary payments');
  sheet.columns = BANK_COLUMNS.map(([key, header]) => ({ key, header, width: Math.max(14, header.length + 2) }));
  sheet.getRow(1).font = { bold: true };
  // Account numbers as text, so Excel keeps leading zeros.
  for (const l of lines) sheet.addRow(l).getCell('accountNumber').numFmt = '@';
  return Buffer.from(await book.xlsx.writeBuffer());
}

const sha = (lines) => createHash('sha256').update(JSON.stringify(lines)).digest('hex');

export async function createBankExport(auth, runId, { format }, req) {
  const { run, entity } = await findRun(auth, runId);
  if (run.status !== 'LOCKED') throw new AppError(409, 'WRONG_STATE', 'Lock the payroll before making the bank file.');
  const { lines, skipped } = await bankRows(auth, run);
  if (!lines.length)
    throw new AppError(
      409,
      'NOTHING_TO_PAY',
      'Nobody in this payroll can be paid by bank file.',
      skipped.map((s) => ({ field: s.employee.employeeCode, message: s.reason })),
    );
  const total = round2(lines.reduce((s, l) => s + l.amount, 0));
  const record = await sequelize.transaction(async (transaction) => {
    const created = await BankPaymentExport.create(
      {
        entityId: entity.id,
        runId: run.id,
        format,
        employeeCount: lines.length,
        totalAmount: total,
        checksum: sha(lines),
        createdByUserId: auth.user.id,
        status: 'GENERATED',
      },
      { transaction },
    );
    // Counts and the total only: account numbers never reach the audit log.
    await audit(
      req,
      'BANK_EXPORT_CREATED',
      'payroll_run',
      run.id,
      { periodMonth: run.periodMonth, format, people: lines.length, total },
      null,
      transaction,
    );
    return created;
  });
  return { id: Number(record.id), format, employeeCount: lines.length, totalAmount: total, skipped };
}

export async function listBankExports(auth, runId) {
  const { run } = await findRun(auth, runId);
  const rows = await BankPaymentExport.findAll({
    where: { runId: run.id },
    include: [
      {
        model: User,
        as: 'createdBy',
        attributes: ['id'],
        include: [{ model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] }],
      },
    ],
    order: [['createdAt', 'DESC']],
  });
  return rows.map((r) => ({
    id: Number(r.id),
    format: r.format,
    employeeCount: r.employeeCount,
    totalAmount: r.totalAmount,
    status: r.status,
    createdBy: person(r.createdBy?.employee),
    createdAt: r.createdAt,
  }));
}

/** The file is made again from the payroll each time; if anything changed since, a new export is needed. */
export async function bankExportFile(auth, exportId, req) {
  const record = await BankPaymentExport.findByPk(exportId, { include: [{ model: PayrollRun, as: 'run' }] });
  if (!record) throw notFound('Export not found.');
  const entity = await requireEntityAccess(auth, record.entityId);
  if (record.status !== 'GENERATED') throw new AppError(409, 'WRONG_STATE', 'This export was cancelled.');
  const { lines } = await bankRows(auth, record.run);
  if (sha(lines) !== record.checksum) {
    throw new AppError(
      409,
      'CHANGED',
      'The payroll or the bank details changed since this export was made. Cancel it and make a new one.',
    );
  }
  await audit(
    req,
    'BANK_EXPORT_DOWNLOADED',
    'payroll_run',
    record.runId,
    { exportId: Number(record.id), people: lines.length },
    null,
  );
  return {
    buffer: await bankFile(record.format, lines, record.run),
    name: `salary-${entity.code}-${record.run.periodMonth}-${record.id}.${record.format === 'CSV' ? 'csv' : 'xlsx'}`,
    contentType:
      record.format === 'CSV'
        ? 'text/csv; charset=utf-8'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}

export async function cancelBankExport(auth, exportId, req) {
  const record = await BankPaymentExport.findByPk(exportId);
  if (!record) throw notFound('Export not found.');
  await requireEntityAccess(auth, record.entityId);
  if (record.status !== 'GENERATED') throw new AppError(409, 'WRONG_STATE', 'Already cancelled.');
  await sequelize.transaction(async (transaction) => {
    await record.update({ status: 'CANCELLED' }, { transaction });
    await audit(
      req,
      'BANK_EXPORT_CANCELLED',
      'payroll_run',
      record.runId,
      { exportId: Number(record.id) },
      null,
      transaction,
    );
  });
  return { id: Number(record.id), status: 'CANCELLED' };
}

/* ======================= Reconciliation (row 167) ======================= */

export async function reconciliation(auth, runId) {
  const { run } = await findRun(auth, runId);
  const scope = await getEmployeeScope(auth);
  const rows = await PayrollEmployee.findAll({
    where: { runId: run.id, ...(scope.all ? {} : { employeeId: scope.employeeIds }) },
    include: [
      { model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] },
      { model: SalaryPayment, as: 'payment' },
    ],
  });
  const items = rows.map((r) => {
    const paid = r.payment?.status === 'PAID' ? (r.payment.paidAmount ?? 0) : 0;
    const difference = round2(r.netPay - paid);
    let result = 'MATCHED';
    if (r.onHold || r.payment?.status === 'ON_HOLD') result = 'ON_HOLD';
    else if (r.payment?.status !== 'PAID') result = r.netPay > 0 ? 'UNPAID' : 'MATCHED';
    else if (Math.abs(difference) >= 0.01) result = 'DIFFERENCE';
    return {
      employee: person(r.employee),
      payable: r.netPay,
      paid,
      difference,
      paidOn: r.payment?.paidOn ?? null,
      reference: r.payment?.reference ?? null,
      reason: r.payment?.remarks ?? null,
      result,
    };
  });
  items.sort(
    (a, b) =>
      (a.result === 'MATCHED') - (b.result === 'MATCHED') ||
      a.employee.displayName.localeCompare(b.employee.displayName),
  );
  const sum = (f) => round2(items.reduce((s, i) => s + i[f], 0));
  return {
    run: { id: Number(run.id), periodMonth: run.periodMonth, status: run.status },
    totals: {
      payable: sum('payable'),
      paid: sum('paid'),
      difference: sum('difference'),
      flagged: items.filter((i) => i.result !== 'MATCHED').length,
    },
    rows: items,
  };
}

/* ======================= Full and final settlement (row 168) ======================= */

/** The payroll month whose period contains a date. */
function monthOf(date, startDay) {
  const [y, m, d] = date.split('-').map(Number);
  if (startDay === 1 || d < startDay) return date.slice(0, 7);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

async function computeSettlement(entity, employee, v, transaction) {
  const setting = await resolvePayrollSetting(entity.id, v.exitDate, { transaction });
  if (!setting) throw new AppError(409, 'NO_PAYROLL_SETTING', 'No payroll setting covers the exit date.');
  const periodMonth = monthOf(v.exitDate, setting.periodStartDay);
  const run = { id: null, entityId: entity.id, periodMonth, ...periodFor(periodMonth, setting.periodStartDay) };
  const ctx = await loadContext(run, transaction, { leaveOutSettled: false });
  const member = ctx.people.get(Number(employee.id));
  if (!member) throw invalid('exitDate', 'This person is not assigned to the entity on the exit date.');
  // Paid up to the exit date only (decision 8).
  member.ranges = member.ranges.map(([a, b]) => [a, b < v.exitDate ? b : v.exitDate]).filter(([a, b]) => a <= b);
  const result = await calculatePerson(run, ctx, Number(employee.id), transaction);

  // Penalties, adjustments and instalments stay with HR's own lines below; the loan is recovered in full.
  const salaryLines = result.lines.filter((l) => !['LOAN', 'PENALTY', 'ADJUSTMENT'].includes(l.sourceType));
  const sum = (type) => round2(salaryLines.filter((l) => l.lineType === type).reduce((s, l) => s + l.amount, 0));
  const salaryDue = round2(sum('EARNING') - sum('DEDUCTION'));

  // Leave encashment: days × monthly Basic ÷ 26 (decisions 6, 7).
  const segment = result.snapshot.segments?.at(-1);
  const basic = segment ? (calculateStructure(segment.lines, segment.baseAmount).amounts.BASIC ?? null) : null;
  const wanted = (v.encash ?? []).filter((e) => e.days > 0);
  const encash = [];
  if (wanted.length) {
    if (basic == null) throw invalid('encash', 'Leave encashment needs a BASIC component in the salary structure.');
    const rate = round2(basic / 26);
    const totals = await yearTotals(entity.id, [Number(employee.id)], Number(v.exitDate.slice(0, 4)), { transaction });
    for (const [i, e] of wanted.entries()) {
      const type = await LeaveType.findOne({ where: { id: e.leaveTypeId, entityId: entity.id }, transaction });
      if (!type || !type.isPaid) throw invalid(`encash.${i}.leaveTypeId`, 'Choose a paid leave type of this entity.');
      const balance = totals.get(`${employee.id}|${type.id}`)?.balance ?? 0;
      if (e.days > balance) throw invalid(`encash.${i}.days`, `${type.code}: only ${balance} days are left.`);
      encash.push({
        leaveTypeId: Number(type.id),
        code: type.code,
        name: type.name,
        days: e.days,
        balance,
        rate,
        amount: round2(e.days * rate),
      });
    }
  }
  const encashDays = round2(encash.reduce((s, e) => s + e.days, 0));
  const encashAmount = round2(encash.reduce((s, e) => s + e.amount, 0));

  const loans = await EmployeeLoan.findAll({
    where: { entityId: entity.id, employeeId: employee.id, status: 'ACTIVE' },
    transaction,
  });
  const done = await recovered(
    loans.map((l) => Number(l.id)),
    transaction,
  );
  const loanLines = loans
    .map((l) => ({ id: Number(l.id), type: l.loanType, balance: round2(l.principal - (done.get(Number(l.id)) ?? 0)) }))
    .filter((l) => l.balance > 0);
  const loanRecovery = round2(loanLines.reduce((s, l) => s + l.balance, 0));

  const otherEarnings = round2(v.otherEarnings ?? 0);
  const otherDeductions = round2(v.otherDeductions ?? 0);
  return {
    salaryDue,
    leaveEncashmentDays: encashDays,
    leaveEncashmentAmount: encashAmount,
    loanRecovery,
    otherEarnings,
    otherDeductions,
    netAmount: round2(salaryDue + encashAmount + otherEarnings - loanRecovery - otherDeductions),
    linesJson: {
      period: { periodMonth, fromDate: run.fromDate, toDate: run.toDate, paidUntil: v.exitDate },
      salaryLines: salaryLines.map((l) => ({
        lineType: l.lineType,
        sourceType: l.sourceType,
        label: l.label,
        amount: l.amount,
        basis: l.basis,
      })),
      exceptions: result.exceptions,
      basicMonthly: basic,
      encash,
      loans: loanLines,
      otherNote: v.otherNote ?? null,
    },
  };
}

const presentSettlement = (s, auth) => ({
  id: Number(s.id),
  employee: person(s.employee),
  exitDate: s.exitDate,
  status: s.status,
  salaryDue: s.salaryDue,
  leaveEncashmentDays: s.leaveEncashmentDays,
  leaveEncashmentAmount: s.leaveEncashmentAmount,
  loanRecovery: s.loanRecovery,
  otherEarnings: s.otherEarnings,
  otherDeductions: s.otherDeductions,
  netAmount: s.netAmount,
  details: s.linesJson,
  reason: s.reason,
  approvedAt: s.approvedAt,
  paidOn: s.paidOn,
  createdAt: s.createdAt,
  isSelf: auth ? Number(s.employeeId) === Number(auth.employee.id) : false,
});
const withEmployee = () => [{ model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] }];

export async function listSettlements(auth, { entityId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const scope = await getEmployeeScope(auth);
  const rows = await FinalSettlement.findAll({
    where: { entityId: entity.id, ...(scope.all ? {} : { employeeId: scope.employeeIds }) },
    include: withEmployee(),
    order: [['createdAt', 'DESC']],
  });
  return rows.map((s) => presentSettlement(s, auth));
}

/** The paid leave balances a settlement can encash (decision 7: HR picks the days per type). */
export async function settlementBalances(auth, { entityId, employeeId, exitDate }) {
  const { entity } = await requireEmployee(auth, entityId, employeeId);
  const types = await LeaveType.findAll({
    where: { entityId: entity.id, isPaid: true, status: 'ACTIVE' },
    order: [['code', 'ASC']],
  });
  const totals = await yearTotals(entity.id, [Number(employeeId)], Number(exitDate.slice(0, 4)));
  return types.map((t) => ({
    leaveTypeId: Number(t.id),
    code: t.code,
    name: t.name,
    balance: totals.get(`${employeeId}|${t.id}`)?.balance ?? 0,
  }));
}

export async function createSettlement(auth, body, req) {
  const id = await sequelize.transaction(async (transaction) => {
    const { entity, employee } = await requireEmployee(auth, body.entityId, body.employeeId, transaction);
    const open = await FinalSettlement.findOne({
      where: { entityId: entity.id, employeeId: employee.id, status: ['DRAFT', 'APPROVED', 'PAID'] },
      transaction,
    });
    if (open)
      throw new AppError(409, 'CONFLICT', 'This person already has a full and final settlement. Cancel it first.');
    const values = await computeSettlement(entity, employee, body, transaction);
    const row = await FinalSettlement.create(
      {
        entityId: entity.id,
        employeeId: employee.id,
        exitDate: body.exitDate,
        status: 'DRAFT',
        reason: body.reason,
        createdByUserId: auth.user.id,
        ...values,
      },
      { transaction },
    );
    await audit(
      req,
      'SETTLEMENT_CREATED',
      'final_settlement',
      row.id,
      { employee: employee.employeeCode, exitDate: body.exitDate },
      body.reason,
      transaction,
    );
    return row.id;
  });
  return presentSettlement(await FinalSettlement.findByPk(id, { include: withEmployee() }), auth);
}

/** A draft is worked out again from the latest attendance, salary and balances. */
export async function recalculateSettlement(auth, id, body, req) {
  await sequelize.transaction(async (transaction) => {
    const row = await FinalSettlement.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!row) throw notFound('Settlement not found.');
    const { entity, employee } = await requireEmployee(auth, row.entityId, row.employeeId, transaction);
    if (row.status !== 'DRAFT') throw new AppError(409, 'WRONG_STATE', 'Only a draft settlement can be changed.');
    const v = { exitDate: row.exitDate, ...body };
    await row.update(
      {
        exitDate: v.exitDate,
        reason: v.reason ?? row.reason,
        ...(await computeSettlement(entity, employee, v, transaction)),
      },
      { transaction },
    );
    await audit(
      req,
      'SETTLEMENT_RECALCULATED',
      'final_settlement',
      row.id,
      { employee: employee.employeeCode, exitDate: v.exitDate },
      null,
      transaction,
    );
  });
  return presentSettlement(await FinalSettlement.findByPk(id, { include: withEmployee() }), auth);
}

async function postEncashment(row, sign, auth, transaction) {
  for (const e of row.linesJson.encash ?? []) {
    await LeaveLedgerEntry.create(
      {
        employeeId: row.employeeId,
        entityId: row.entityId,
        leaveTypeId: e.leaveTypeId,
        entryType: 'ADJUSTMENT',
        units: sign * e.days,
        effectiveDate: row.exitDate,
        reason:
          sign < 0
            ? `Encashed in full and final settlement #${row.id}`
            : `Settlement #${row.id} cancelled: encashment returned`,
        createdByUserId: auth.user.id,
      },
      { transaction },
    );
  }
}

/** DRAFT → APPROVED / PAID / CANCELLED (row 168: approval; separation history is kept). */
export async function decideSettlement(auth, id, { decision, paidOn, remark }, req) {
  return sequelize.transaction(async (transaction) => {
    const row = await FinalSettlement.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!row) throw notFound('Settlement not found.');
    const { employee } = await requireEmployee(auth, row.entityId, row.employeeId, transaction);
    if (Number(employee.id) === Number(auth.employee.id)) {
      throw new AppError(403, 'SELF_APPROVAL', 'You cannot decide your own settlement.');
    }
    if (decision === 'APPROVE') {
      if (row.status !== 'DRAFT') throw new AppError(409, 'WRONG_STATE', 'Only a draft can be approved.');
      const blocking = (row.linesJson.exceptions ?? []).filter((e) => e.blocking && e.code !== 'ON_HOLD');
      if (blocking.length) {
        throw new AppError(409, 'NOT_READY', `Fix these first: ${blocking.map((e) => e.message).join(' ')}`);
      }
      const { periodMonth } = row.linesJson.period;
      const run = await PayrollRun.findOne({ where: { entityId: row.entityId, periodMonth }, transaction });
      if (run && run.status !== 'DRAFT') {
        const inRun = await PayrollEmployee.count({
          where: { runId: run.id, employeeId: row.employeeId },
          transaction,
        });
        if (inRun) {
          throw new AppError(
            409,
            'IN_PAYROLL',
            `The ${periodMonth} payroll already pays this person. Reopen and recalculate it first.`,
          );
        }
      }
      await row.update({ status: 'APPROVED', approvedByUserId: auth.user.id, approvedAt: new Date() }, { transaction });
      await postEncashment(row, -1, auth, transaction);
    } else if (decision === 'PAID') {
      if (row.status !== 'APPROVED') throw new AppError(409, 'WRONG_STATE', 'Approve the settlement first.');
      await row.update({ status: 'PAID', paidOn }, { transaction });
      await EmployeeLoan.update(
        { status: 'CLOSED' },
        { where: { id: (row.linesJson.loans ?? []).map((l) => l.id), status: 'ACTIVE' }, transaction },
      );
    } else {
      if (!['DRAFT', 'APPROVED'].includes(row.status))
        throw new AppError(409, 'WRONG_STATE', 'A paid settlement cannot be cancelled.');
      if (row.status === 'APPROVED') await postEncashment(row, 1, auth, transaction);
      await row.update({ status: 'CANCELLED' }, { transaction });
    }
    await audit(
      req,
      { APPROVE: 'SETTLEMENT_APPROVED', PAID: 'SETTLEMENT_PAID', CANCEL: 'SETTLEMENT_CANCELLED' }[decision],
      'final_settlement',
      row.id,
      { employee: employee.employeeCode, exitDate: row.exitDate, paidOn: paidOn ?? null },
      remark,
      transaction,
    );
    return { id: Number(row.id), status: row.status };
  });
}
