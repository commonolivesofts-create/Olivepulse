import ExcelJS from 'exceljs';
import { Op } from 'sequelize';
import {
  sequelize,
  Employee,
  EmployeeEntityAssignment,
  EmployeeLoan,
  EmployeePenalty,
  EmployeePenaltyAttachment,
  PayrollAdjustment,
  PayrollAdjustmentType,
  PayrollEmployee,
  PayrollLine,
  PayrollRun,
  User,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { checkFile } from '../../services/attachments/fileTypes.js';
import { removeFile, saveFile } from '../../services/attachments/storage.js';
import { getEmployeeScope } from '../../services/scope.service.js';
import { AppError } from '../../utils/AppError.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';
import { requireEmployee } from './salaries.service.js';

/**
 * Stage 10D — manual penalties (rows 155, 156), one-time adjustments incl. TDS (row 157, decision 3) and loans /
 * salary advances (row 148). Entries are charged by the payroll calculation (Stage 10C) and marked as charged when
 * the payroll is locked (Stage 10E), so each entry is charged only once.
 */

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const invalid = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);
const person = (e) => (e ? { id: Number(e.id), displayName: e.displayName, employeeCode: e.employeeCode } : null);
const userName = (as) => ({
  model: User,
  as,
  attributes: ['id'],
  include: [{ model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] }],
});
const notSelf = (auth, employeeId, what) => {
  if (Number(employeeId) === Number(auth.employee.id)) {
    throw new AppError(403, 'SELF_APPROVAL', `You cannot decide ${what} for yourself.`);
  }
};

async function audit(req, action, resourceType, id, newValue, reason, transaction) {
  await recordAudit(
    { ...auditContext(req), action, resourceType, resourceId: id, newValue, reason: reason ?? null },
    transaction,
  );
}

/** Refuses entries for a month whose payroll is already locked (row 155: no direct change to locked payroll). */
async function assertMonthOpenForPayroll(entityId, periodMonth, transaction) {
  const run = await PayrollRun.findOne({ where: { entityId, periodMonth }, transaction });
  if (run && run.status !== 'DRAFT') {
    throw new AppError(
      409,
      'PAYROLL_CLOSED',
      `The payroll for ${periodMonth} is already ${run.status.toLowerCase()}. Enter it in a later month.`,
    );
  }
}

async function scopedWhere(auth, entityId) {
  const entity = await requireEntityAccess(auth, entityId);
  const scope = await getEmployeeScope(auth);
  return { entity, where: { entityId: entity.id, ...(scope.all ? {} : { employeeId: scope.employeeIds }) } };
}

/* ======================= Penalties (rows 155, 156) ======================= */

const presentPenalty = (p) => ({
  id: Number(p.id),
  employee: person(p.employee),
  penaltyDate: p.penaltyDate,
  category: p.category,
  amount: p.amount,
  reason: p.reason,
  policyBasis: p.policyBasis,
  status: p.status,
  kind: !p.reversesPenaltyId
    ? 'PENALTY'
    : p.status === 'REVERSED' && p.previousAmount == null
      ? 'REVERSAL'
      : 'AMENDMENT',
  reversesPenaltyId: p.reversesPenaltyId ? Number(p.reversesPenaltyId) : null,
  previousAmount: p.previousAmount,
  proposedBy: person(p.proposedBy?.employee),
  decidedBy: person(p.decidedBy?.employee),
  decidedAt: p.decidedAt,
  decisionRemark: p.decisionRemark,
  charged: Boolean(p.chargedRunId),
  isSelf: false,
  attachments: (p.attachments ?? [])
    .filter((a) => !a.deletedAt)
    .map((a) => ({ id: Number(a.id), originalName: a.originalName, byteSize: a.byteSize, createdAt: a.createdAt })),
  createdAt: p.createdAt,
});
const penaltyInclude = () => [
  { model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] },
  userName('proposedBy'),
  userName('decidedBy'),
  { model: EmployeePenaltyAttachment, as: 'attachments' },
];

export async function listPenalties(auth, { entityId, status, from, to }) {
  const { where } = await scopedWhere(auth, entityId);
  const rows = await EmployeePenalty.findAll({
    where: {
      ...where,
      ...(status ? { status } : {}),
      ...(from && to ? { penaltyDate: { [Op.between]: [from, to] } } : {}),
    },
    include: penaltyInclude(),
    order: [
      ['penaltyDate', 'DESC'],
      ['id', 'DESC'],
    ],
    limit: 500,
  });
  return rows.map((r) => ({ ...presentPenalty(r), isSelf: Number(r.employeeId) === Number(auth.employee.id) }));
}

async function findPenalty(auth, id, transaction) {
  const row = await EmployeePenalty.findByPk(id, {
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  });
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Penalty not found.');
  const { employee, entity } = await requireEmployee(auth, row.entityId, row.employeeId, transaction);
  return { row, employee, entity };
}

const getPenalty = async (id) => presentPenalty(await EmployeePenalty.findByPk(id, { include: penaltyInclude() }));

export async function proposePenalty(auth, body, req) {
  const id = await sequelize.transaction(async (transaction) => {
    const { entity, employee } = await requireEmployee(auth, body.entityId, body.employeeId, transaction);
    const duplicate = await EmployeePenalty.findOne({
      where: {
        employeeId: employee.id,
        entityId: entity.id,
        penaltyDate: body.penaltyDate,
        category: body.category,
        amount: body.amount,
        status: ['PROPOSED', 'APPROVED'],
        reversesPenaltyId: null,
      },
      transaction,
    });
    if (duplicate) {
      throw new AppError(409, 'DUPLICATE', 'The same penalty for this person and date already exists.');
    }
    const row = await EmployeePenalty.create(
      {
        employeeId: employee.id,
        entityId: entity.id,
        penaltyDate: body.penaltyDate,
        category: body.category,
        amount: body.amount,
        reason: body.reason,
        policyBasis: body.policyBasis,
        status: 'PROPOSED',
        proposedByUserId: auth.user.id,
      },
      { transaction },
    );
    await audit(
      req,
      'PENALTY_PROPOSED',
      'employee_penalty',
      row.id,
      { employee: employee.employeeCode, entity: entity.code, date: body.penaltyDate, category: body.category },
      body.reason,
      transaction,
    );
    return row.id;
  });
  return getPenalty(id);
}

/** Approve or reject a proposed penalty or amendment. Approving an amendment reverses the penalty it replaces. */
export async function decidePenalty(auth, id, { decision, remark }, req) {
  await sequelize.transaction(async (transaction) => {
    const { row, employee } = await findPenalty(auth, id, transaction);
    if (row.status !== 'PROPOSED') throw new AppError(409, 'WRONG_STATE', 'This penalty is already decided.');
    notSelf(auth, employee.id, 'a penalty');
    const decided = { decidedByUserId: auth.user.id, decidedAt: new Date(), decisionRemark: remark ?? null };
    if (decision === 'APPROVE' && row.reversesPenaltyId) {
      const original = await EmployeePenalty.findByPk(row.reversesPenaltyId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (original.status !== 'APPROVED' || original.chargedRunId) {
        throw new AppError(409, 'WRONG_STATE', 'The penalty this amends can no longer be changed.');
      }
      await original.update({ status: 'REVERSED' }, { transaction });
    }
    await row.update({ status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED', ...decided }, { transaction });
    await audit(
      req,
      decision === 'APPROVE' ? 'PENALTY_APPROVED' : 'PENALTY_REJECTED',
      'employee_penalty',
      row.id,
      { employee: employee.employeeCode, date: row.penaltyDate, amended: Boolean(row.reversesPenaltyId) },
      remark,
      transaction,
    );
  });
  return getPenalty(id);
}

function assertChangeable(original) {
  if (original.status !== 'APPROVED') {
    throw new AppError(409, 'WRONG_STATE', 'Only an approved penalty can be amended or reversed.');
  }
  if (original.chargedRunId) {
    throw new AppError(
      409,
      'ALREADY_PAID',
      'This penalty was deducted in a locked payroll. Correct it with an earning adjustment in a later month.',
    );
  }
}

/** Row 156: an amendment is a new proposal with the old amount; the old penalty stays until it is approved. */
export async function amendPenalty(auth, id, { amount, reason }, req) {
  const newId = await sequelize.transaction(async (transaction) => {
    const { row: original, employee } = await findPenalty(auth, id, transaction);
    assertChangeable(original);
    const open = await EmployeePenalty.findOne({
      where: { reversesPenaltyId: original.id, status: 'PROPOSED' },
      transaction,
    });
    if (open)
      throw new AppError(409, 'PENDING_EXISTS', 'An amendment of this penalty is already waiting for a decision.');
    if (amount === original.amount) throw invalid('amount', 'The new amount is the same as the current one.');
    const row = await EmployeePenalty.create(
      {
        employeeId: original.employeeId,
        entityId: original.entityId,
        penaltyDate: original.penaltyDate,
        category: original.category,
        amount,
        reason,
        policyBasis: original.policyBasis,
        status: 'PROPOSED',
        proposedByUserId: auth.user.id,
        reversesPenaltyId: original.id,
        previousAmount: original.amount,
      },
      { transaction },
    );
    await audit(
      req,
      'PENALTY_AMENDMENT_PROPOSED',
      'employee_penalty',
      row.id,
      { employee: employee.employeeCode, amends: Number(original.id) },
      reason,
      transaction,
    );
    return row.id;
  });
  return getPenalty(newId);
}

/** Row 156: a reversal is its own audited entry; the reversed penalty is no longer charged. */
export async function reversePenalty(auth, id, { reason }, req) {
  const newId = await sequelize.transaction(async (transaction) => {
    const { row: original, employee } = await findPenalty(auth, id, transaction);
    assertChangeable(original);
    notSelf(auth, employee.id, 'a penalty');
    await original.update({ status: 'REVERSED' }, { transaction });
    const row = await EmployeePenalty.create(
      {
        employeeId: original.employeeId,
        entityId: original.entityId,
        penaltyDate: original.penaltyDate,
        category: original.category,
        amount: original.amount,
        reason,
        policyBasis: original.policyBasis,
        status: 'REVERSED',
        proposedByUserId: auth.user.id,
        decidedByUserId: auth.user.id,
        decidedAt: new Date(),
        reversesPenaltyId: original.id,
      },
      { transaction },
    );
    await audit(
      req,
      'PENALTY_REVERSED',
      'employee_penalty',
      row.id,
      { employee: employee.employeeCode, reverses: Number(original.id) },
      reason,
      transaction,
    );
    return row.id;
  });
  return getPenalty(newId);
}

/* ----- penalty files ----- */

export async function addPenaltyFile(auth, id, upload, req) {
  const { row } = await findPenalty(auth, id);
  if (row.status !== 'PROPOSED') {
    throw new AppError(409, 'WRONG_STATE', 'Files can be added while the penalty is waiting for a decision.');
  }
  const { mimeType, name } = await checkFile(upload.buffer, upload.originalname);
  const stored = await saveFile(upload.buffer);
  try {
    await sequelize.transaction(async (transaction) => {
      await EmployeePenaltyAttachment.create(
        {
          penaltyId: row.id,
          uploadedByUserId: auth.user.id,
          storageKey: stored.storageKey,
          originalName: name,
          mimeType,
          byteSize: upload.buffer.length,
          checksum: stored.checksum,
        },
        { transaction },
      );
      await audit(req, 'PENALTY_FILE_ADDED', 'employee_penalty', row.id, { file: name }, null, transaction);
    });
  } catch (error) {
    await removeFile(stored.storageKey).catch(() => {});
    throw error;
  }
  return getPenalty(id);
}

export async function findPenaltyFile(auth, id, fileId) {
  const { row } = await findPenalty(auth, id);
  const file = await EmployeePenaltyAttachment.findOne({ where: { id: fileId, penaltyId: row.id, deletedAt: null } });
  if (!file) throw new AppError(404, 'NOT_FOUND', 'File not found.');
  return file;
}

/* ======================= Adjustments (row 157) ======================= */

const presentAdjustment = (a, auth) => ({
  id: Number(a.id),
  employee: person(a.employee),
  periodMonth: a.periodMonth,
  adjustmentType: a.adjustmentType
    ? {
        id: Number(a.adjustmentType.id),
        code: a.adjustmentType.code,
        name: a.adjustmentType.name,
        kind: a.adjustmentType.kind,
      }
    : null,
  amount: a.amount,
  explanation: a.explanation,
  status: a.status,
  createdBy: person(a.createdBy?.employee),
  approvedAt: a.approvedAt,
  charged: Boolean(a.chargedRunId),
  isSelf: auth ? Number(a.employeeId) === Number(auth.employee.id) : false,
});
const adjustmentInclude = () => [
  { model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] },
  { model: PayrollAdjustmentType, as: 'adjustmentType', attributes: ['id', 'code', 'name', 'kind'] },
  userName('createdBy'),
];

export async function listAdjustments(auth, { entityId, periodMonth, status }) {
  const { where } = await scopedWhere(auth, entityId);
  const rows = await PayrollAdjustment.findAll({
    where: { ...where, ...(periodMonth ? { periodMonth } : {}), ...(status ? { status } : {}) },
    include: adjustmentInclude(),
    order: [
      ['periodMonth', 'DESC'],
      ['id', 'DESC'],
    ],
    limit: 1000,
  });
  return rows.map((r) => presentAdjustment(r, auth));
}

async function activeType(entityId, typeId, transaction) {
  const type = await PayrollAdjustmentType.findOne({ where: { id: typeId, entityId }, transaction });
  if (!type || type.status !== 'ACTIVE')
    throw invalid('adjustmentTypeId', 'Choose an active adjustment type of this entity.');
  return type;
}

export async function createAdjustment(auth, body, req) {
  const id = await sequelize.transaction(async (transaction) => {
    const { entity, employee } = await requireEmployee(auth, body.entityId, body.employeeId, transaction);
    const type = await activeType(entity.id, body.adjustmentTypeId, transaction);
    if (type.reasonRequired && !body.explanation) throw invalid('explanation', 'Explain this entry.');
    await assertMonthOpenForPayroll(entity.id, body.periodMonth, transaction);
    const row = await PayrollAdjustment.create(
      {
        employeeId: employee.id,
        entityId: entity.id,
        periodMonth: body.periodMonth,
        adjustmentTypeId: type.id,
        amount: body.amount,
        explanation: body.explanation ?? null,
        status: 'PENDING',
        createdByUserId: auth.user.id,
      },
      { transaction },
    );
    await audit(
      req,
      'ADJUSTMENT_ENTERED',
      'payroll_adjustment',
      row.id,
      { employee: employee.employeeCode, type: type.code, periodMonth: body.periodMonth },
      body.explanation,
      transaction,
    );
    return row.id;
  });
  return presentAdjustment(await PayrollAdjustment.findByPk(id, { include: adjustmentInclude() }), auth);
}

/** Approve or reject several pending adjustments at once (e.g. a month's imported TDS). */
export async function decideAdjustments(auth, { ids, decision }, req) {
  return sequelize.transaction(async (transaction) => {
    const rows = await PayrollAdjustment.findAll({ where: { id: ids }, transaction, lock: transaction.LOCK.UPDATE });
    if (rows.length !== ids.length) throw new AppError(404, 'NOT_FOUND', 'Some entries were not found.');
    for (const row of rows) {
      const { employee } = await requireEmployee(auth, row.entityId, row.employeeId, transaction);
      if (row.status !== 'PENDING') throw new AppError(409, 'WRONG_STATE', 'Some entries are already decided.');
      notSelf(auth, employee.id, 'an adjustment');
      await assertMonthOpenForPayroll(row.entityId, row.periodMonth, transaction);
      await row.update(
        decision === 'APPROVE'
          ? { status: 'APPROVED', approvedByUserId: auth.user.id, approvedAt: new Date() }
          : { status: 'REJECTED', approvedByUserId: auth.user.id, approvedAt: new Date() },
        { transaction },
      );
      await audit(
        req,
        decision === 'APPROVE' ? 'ADJUSTMENT_APPROVED' : 'ADJUSTMENT_REJECTED',
        'payroll_adjustment',
        row.id,
        { employee: employee.employeeCode, periodMonth: row.periodMonth },
        null,
        transaction,
      );
    }
    return { count: rows.length, status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED' };
  });
}

export async function cancelAdjustment(auth, id, { reason }, req) {
  return sequelize.transaction(async (transaction) => {
    const row = await PayrollAdjustment.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Entry not found.');
    const { employee } = await requireEmployee(auth, row.entityId, row.employeeId, transaction);
    if (!['PENDING', 'APPROVED'].includes(row.status) || row.chargedRunId) {
      throw new AppError(409, 'WRONG_STATE', 'This entry can no longer be cancelled.');
    }
    await assertMonthOpenForPayroll(row.entityId, row.periodMonth, transaction);
    await row.update({ status: 'CANCELLED' }, { transaction });
    await audit(
      req,
      'ADJUSTMENT_CANCELLED',
      'payroll_adjustment',
      row.id,
      { employee: employee.employeeCode, periodMonth: row.periodMonth },
      reason,
      transaction,
    );
    return { id: Number(row.id), status: 'CANCELLED' };
  });
}

const cellText = (v) => {
  if (v == null) return '';
  if (typeof v === 'object') return String(v.text ?? v.result ?? v.richText?.map((r) => r.text).join('') ?? '').trim();
  return String(v).trim();
};

/**
 * Excel import of one adjustment type for a month (decision 3: TDS amounts). Columns: Employee code, Amount,
 * Explanation. All rows are checked first; nothing is saved when any row is wrong.
 */
export async function importAdjustments(auth, { entityId, adjustmentTypeId, periodMonth, file }, req) {
  const entity = await requireEntityAccess(auth, entityId);
  const type = await activeType(entity.id, adjustmentTypeId);
  await assertMonthOpenForPayroll(entity.id, periodMonth);
  const book = new ExcelJS.Workbook();
  try {
    await book.xlsx.load(file.buffer);
  } catch {
    throw new AppError(400, 'FILE_INVALID', 'This is not an Excel file (.xlsx).');
  }
  const sheet = book.worksheets[0];
  if (!sheet) throw new AppError(400, 'FILE_INVALID', 'The file has no sheet.');
  const raw = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNo) => {
    if (rowNo === 1) return;
    const cells = [1, 2, 3].map((c) => row.getCell(c).value);
    if (cells.every((v) => cellText(v) === '')) return;
    raw.push({ rowNo, code: cellText(cells[0]), amount: cellText(cells[1]), explanation: cellText(cells[2]) });
  });
  if (!raw.length) throw new AppError(400, 'FILE_EMPTY', 'The file has no rows.');
  if (raw.length > 2000) throw new AppError(400, 'FILE_TOO_LONG', 'At most 2,000 rows per file.');

  const scope = await getEmployeeScope(auth);
  // Inactive people cannot get new adjustments (2026-12-02): their codes are reported as unknown.
  const people = await Employee.findAll({
    where: { employeeCode: [...new Set(raw.map((r) => r.code))], status: 'ACTIVE' },
  });
  const byCode = new Map(people.map((p) => [p.employeeCode, p]));
  const members = await EmployeeEntityAssignment.findAll({
    where: { entityId: entity.id, employeeId: people.map((p) => p.id) },
  });
  const inEntity = new Set(members.map((m) => Number(m.employeeId)));
  const seen = new Set();
  const errors = [];
  const valid = [];
  for (const r of raw) {
    const employee = byCode.get(r.code);
    const amount = Number(r.amount);
    let error = null;
    if (!r.code) error = 'Enter the employee code.';
    else if (
      !employee ||
      !inEntity.has(Number(employee.id)) ||
      !(scope.all || scope.employeeIds.includes(Number(employee.id)))
    )
      error = `No employee ${r.code} in this entity.`;
    else if (seen.has(r.code)) error = `${r.code} is in the file twice.`;
    else if (!Number.isFinite(amount) || amount <= 0 || round2(amount) !== amount)
      error = 'Enter an amount above 0 with at most 2 decimals.';
    else if (type.reasonRequired && !r.explanation) error = 'Explain this entry (column C).';
    else if (r.explanation.length > 500) error = 'The explanation is longer than 500 characters.';
    seen.add(r.code);
    if (error) errors.push({ rowNo: r.rowNo, code: r.code, error });
    else valid.push({ employee, amount, explanation: r.explanation || null });
  }
  if (errors.length) {
    return { saved: 0, errors };
  }
  await sequelize.transaction(async (transaction) => {
    await PayrollAdjustment.bulkCreate(
      valid.map((v) => ({
        employeeId: v.employee.id,
        entityId: entity.id,
        periodMonth,
        adjustmentTypeId: type.id,
        amount: v.amount,
        explanation: v.explanation,
        status: 'PENDING',
        createdByUserId: auth.user.id,
      })),
      { transaction },
    );
    await audit(
      req,
      'ADJUSTMENTS_IMPORTED',
      'payroll_adjustment',
      null,
      { entity: entity.code, type: type.code, periodMonth, rows: valid.length, file: file.originalname },
      null,
      transaction,
    );
  });
  return { saved: valid.length, errors: [] };
}

/* ======================= Loans and advances (row 148) ======================= */

/** Instalments recovered in locked payrolls, per loan id (a loan balance only goes down once payroll is final). */
export async function recovered(loanIds, transaction) {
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

const presentLoan = (l, done, auth) => ({
  id: Number(l.id),
  employee: person(l.employee),
  loanType: l.loanType,
  principal: l.principal,
  instalment: l.instalment,
  startMonth: l.startMonth,
  status: l.status,
  reason: l.reason,
  recovered: round2(done ?? 0),
  balance: round2(l.principal - (done ?? 0)),
  approvedAt: l.approvedAt,
  isSelf: auth ? Number(l.employeeId) === Number(auth.employee.id) : false,
});

export async function listLoans(auth, { entityId, status }) {
  const { where } = await scopedWhere(auth, entityId);
  const rows = await EmployeeLoan.findAll({
    where: { ...where, ...(status ? { status } : {}) },
    include: [{ model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] }],
    order: [['createdAt', 'DESC']],
  });
  const done = await recovered(rows.map((r) => Number(r.id)));
  return rows.map((r) => presentLoan(r, done.get(Number(r.id)), auth));
}

export async function createLoan(auth, body, req) {
  if (body.instalment > body.principal) throw invalid('instalment', 'The instalment cannot be more than the amount.');
  const id = await sequelize.transaction(async (transaction) => {
    const { entity, employee } = await requireEmployee(auth, body.entityId, body.employeeId, transaction);
    const row = await EmployeeLoan.create(
      {
        employeeId: employee.id,
        entityId: entity.id,
        loanType: body.loanType,
        principal: body.principal,
        instalment: body.instalment,
        startMonth: body.startMonth,
        reason: body.reason,
        status: 'PENDING',
        createdByUserId: auth.user.id,
      },
      { transaction },
    );
    await audit(
      req,
      'LOAN_CREATED',
      'employee_loan',
      row.id,
      { employee: employee.employeeCode, type: body.loanType, startMonth: body.startMonth },
      body.reason,
      transaction,
    );
    return row.id;
  });
  const loan = await EmployeeLoan.findByPk(id, {
    include: [{ model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] }],
  });
  return presentLoan(loan, 0, auth);
}

export async function decideLoan(auth, id, { decision, remark }, req) {
  return sequelize.transaction(async (transaction) => {
    const row = await EmployeeLoan.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Loan not found.');
    const { employee } = await requireEmployee(auth, row.entityId, row.employeeId, transaction);
    if (decision === 'CANCEL') {
      if (!['PENDING', 'ACTIVE'].includes(row.status)) throw new AppError(409, 'WRONG_STATE', 'This loan is closed.');
      const done = (await recovered([Number(row.id)], transaction)).get(Number(row.id)) ?? 0;
      if (done > 0) {
        throw new AppError(
          409,
          'ALREADY_RECOVERED',
          'Instalments were already recovered; the loan cannot be cancelled.',
        );
      }
      await row.update({ status: 'CANCELLED' }, { transaction });
    } else {
      if (row.status !== 'PENDING') throw new AppError(409, 'WRONG_STATE', 'This loan is already decided.');
      notSelf(auth, employee.id, 'a loan');
      await row.update(
        decision === 'APPROVE'
          ? { status: 'ACTIVE', approvedByUserId: auth.user.id, approvedAt: new Date() }
          : { status: 'CANCELLED', approvedByUserId: auth.user.id, approvedAt: new Date() },
        { transaction },
      );
    }
    await audit(
      req,
      { APPROVE: 'LOAN_APPROVED', REJECT: 'LOAN_REJECTED', CANCEL: 'LOAN_CANCELLED' }[decision],
      'employee_loan',
      row.id,
      { employee: employee.employeeCode },
      remark,
      transaction,
    );
    return { id: Number(row.id), status: row.status };
  });
}

/* ======================= What a payroll run charges ======================= */

/**
 * The extra lines of one person's payroll: approved penalties not yet charged (dated up to the end of the
 * period), approved adjustments of this month and loan instalments (never more than the balance, row 148).
 */
export async function entryLines(run, employeeId, transaction) {
  const notCharged = { [Op.or]: [{ chargedRunId: null }, { chargedRunId: run.id }] };
  const [penalties, adjustments, loans] = await Promise.all([
    EmployeePenalty.findAll({
      where: {
        entityId: run.entityId,
        employeeId,
        status: 'APPROVED',
        penaltyDate: { [Op.lte]: run.toDate },
        ...notCharged,
      },
      order: [['penaltyDate', 'ASC']],
      transaction,
    }),
    PayrollAdjustment.findAll({
      where: { entityId: run.entityId, employeeId, status: 'APPROVED', periodMonth: run.periodMonth, ...notCharged },
      include: [{ model: PayrollAdjustmentType, as: 'adjustmentType' }],
      order: [['id', 'ASC']],
      transaction,
    }),
    EmployeeLoan.findAll({
      where: { entityId: run.entityId, employeeId, status: 'ACTIVE', startMonth: { [Op.lte]: run.periodMonth } },
      transaction,
    }),
  ]);
  const done = await recovered(
    loans.map((l) => Number(l.id)),
    transaction,
  );
  const lines = [];
  for (const p of penalties) {
    lines.push({
      lineType: 'DEDUCTION',
      sourceType: 'PENALTY',
      sourceRef: `P:${p.id}`,
      componentId: null,
      label: `Penalty — ${p.category}`,
      amount: p.amount,
      basis: { date: p.penaltyDate, reason: p.reason, policyBasis: p.policyBasis },
    });
  }
  for (const a of adjustments) {
    lines.push({
      lineType: a.adjustmentType.kind,
      sourceType: 'ADJUSTMENT',
      sourceRef: `A:${a.id}`,
      componentId: a.adjustmentType.componentId ? Number(a.adjustmentType.componentId) : null,
      label: a.adjustmentType.name,
      amount: a.amount,
      basis: { explanation: a.explanation },
    });
  }
  for (const l of loans) {
    const balance = round2(l.principal - (done.get(Number(l.id)) ?? 0));
    const amount = round2(Math.min(l.instalment, balance));
    if (amount <= 0) continue;
    lines.push({
      lineType: 'DEDUCTION',
      sourceType: 'LOAN',
      sourceRef: `L:${l.id}`,
      componentId: null,
      label: l.loanType === 'ADVANCE' ? 'Salary advance recovery' : 'Loan instalment',
      amount,
      basis: { principal: l.principal, balanceBefore: balance, balanceAfter: round2(balance - amount) },
    });
  }
  return lines;
}
