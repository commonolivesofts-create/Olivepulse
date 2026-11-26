import {
  sequelize,
  Employee,
  EmployeePayrollProfile,
  Entity,
  PayrollEmployee,
  PayrollLine,
  PayrollRun,
  Payslip,
  SalaryComponent,
  SalaryPayment,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { checkFile } from '../../services/attachments/fileTypes.js';
import { filePath, removeFile, saveFile } from '../../services/attachments/storage.js';
import { getEmployeeScope } from '../../services/scope.service.js';
import { AppError } from '../../utils/AppError.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';
import { buildPayslipPdf } from './payslipPdf.js';
import { readFile } from 'node:fs/promises';

/**
 * Stage 10F — payslips (rows 163, 164), payment status (row 165) and the employee's own payroll pages (rows 136–138).
 * Employees only ever see months with a PUBLISHED payslip; drafts and withdrawn versions stay hidden.
 */

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const notFound = () => new AppError(404, 'NOT_FOUND', 'Not found.');
const person = (e) => ({ id: Number(e.id), displayName: e.displayName, employeeCode: e.employeeCode });
const monthLabel = (month) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
};
const dmy = (date) => date.split('-').reverse().join('-');
const LOGO_TYPES = ['image/png', 'image/jpeg'];
const MAX_LOGO_BYTES = 1024 * 1024;

async function findRun(auth, id, options = {}) {
  const run = await PayrollRun.findByPk(id, options);
  if (!run) throw new AppError(404, 'NOT_FOUND', 'Payroll month not found.');
  const entity = await requireEntityAccess(auth, run.entityId);
  return { run, entity };
}

const assertFinal = (run) => {
  if (!['APPROVED', 'LOCKED'].includes(run.status)) {
    throw new AppError(409, 'WRONG_STATE', 'Payslips and payments are only for an approved or locked payroll.');
  }
};

/* ---------------- Entity logo (used on payslips) ---------------- */

export async function setEntityLogo(auth, entityId, upload, req) {
  const entity = await requireEntityAccess(auth, entityId);
  if (upload.buffer.length > MAX_LOGO_BYTES) throw new AppError(413, 'FILE_TOO_LARGE', 'The logo is larger than 1 MB.');
  const { mimeType } = await checkFile(upload.buffer, upload.originalname);
  if (!LOGO_TYPES.includes(mimeType)) throw new AppError(400, 'FILE_TYPE', 'Use a PNG or JPEG picture for the logo.');
  const stored = await saveFile(upload.buffer);
  const previous = entity.logoStorageKey;
  try {
    await sequelize.transaction(async (transaction) => {
      await Entity.update({ logoStorageKey: stored.storageKey }, { where: { id: entity.id }, transaction });
      await recordAudit(
        {
          ...auditContext(req),
          action: 'ENTITY_LOGO_CHANGED',
          resourceType: 'entity',
          resourceId: entity.id,
          newValue: { entity: entity.code, byteSize: upload.buffer.length },
        },
        transaction,
      );
    });
  } catch (error) {
    await removeFile(stored.storageKey).catch(() => {});
    throw error;
  }
  if (previous) await removeFile(previous).catch(() => {});
  return { hasLogo: true };
}

export async function entityLogo(auth, entityId) {
  const entity = await requireEntityAccess(auth, entityId);
  if (!entity.logoStorageKey) throw new AppError(404, 'NOT_FOUND', 'This entity has no logo.');
  const head = await readFile(filePath(entity.logoStorageKey)).catch(() => null);
  if (!head) throw new AppError(404, 'NOT_FOUND', 'This entity has no logo.');
  return { storageKey: entity.logoStorageKey, mimeType: head[0] === 0x89 ? 'image/png' : 'image/jpeg' };
}

/* ---------------- Building and publishing payslips ---------------- */

async function slipData(run, entity, row, version, publishedAt) {
  const [lines, profile] = await Promise.all([
    PayrollLine.findAll({
      where: { payrollEmployeeId: row.id },
      include: [{ model: SalaryComponent, as: 'component', attributes: ['displayOrder'] }],
      order: [['id', 'ASC']],
    }),
    EmployeePayrollProfile.findByPk(row.employeeId),
  ]);
  const pick = (type) =>
    lines
      .filter((l) => l.lineType === type)
      .sort((a, b) => (a.component?.displayOrder ?? 999) - (b.component?.displayOrder ?? 999) || a.id - b.id)
      .map((l) => ({ label: l.label, amount: l.amount }));
  let logo = null;
  if (entity.logoStorageKey) logo = await readFile(filePath(entity.logoStorageKey)).catch(() => null);
  return {
    entity: { name: entity.name, address: entity.address, logo },
    monthLabel: monthLabel(run.periodMonth),
    period: `${dmy(run.fromDate)} to ${dmy(run.toDate)}`,
    employee: {
      name: row.employee.displayName,
      code: row.employee.employeeCode,
      pan: profile?.pan ?? null,
      uan: profile?.uan ?? null,
      bank: profile?.bankAccountHint ? `${profile.bankName ?? 'Bank'}, ending ${profile.bankAccountHint}` : null,
    },
    payableDays: row.payableDays,
    periodDays: row.periodDays,
    lopDays: row.lopDays,
    earnings: pick('EARNING'),
    deductions: pick('DEDUCTION'),
    employer: pick('EMPLOYER'),
    gross: row.gross,
    totalDeductions: row.totalDeductions,
    netPay: row.netPay,
    rounding: row.snapshotJson?.rounding ?? 0,
    version,
    publishedOn: dmy(publishedAt.toISOString().slice(0, 10)),
  };
}

/**
 * Publishes payslips for everyone in the month (or the people given) who has no published one yet: a new PDF
 * version each time (row 164). Salaries on hold are left out until the hold is released.
 */
export async function publishPayslips(auth, runId, { employeeIds }, req) {
  const { run, entity } = await findRun(auth, runId);
  assertFinal(run);
  const scope = await getEmployeeScope(auth);
  let wanted = employeeIds?.length ? employeeIds.map(Number) : null;
  if (!scope.all) wanted = (wanted ?? scope.employeeIds).filter((id) => scope.employeeIds.includes(Number(id)));
  const rows = await PayrollEmployee.findAll({
    where: { runId: run.id, ...(wanted ? { employeeId: wanted } : {}) },
    include: [
      { model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] },
      { model: Payslip, as: 'payslips' },
    ],
  });
  const fresh = await Entity.findByPk(entity.id);
  let published = 0;
  let skippedHold = 0;
  let already = 0;
  for (const row of rows) {
    if (row.onHold) {
      skippedHold += 1;
      continue;
    }
    if (row.payslips.some((p) => p.status === 'PUBLISHED')) {
      already += 1;
      continue;
    }
    const version = Math.max(0, ...row.payslips.map((p) => p.version)) + 1;
    const now = new Date();
    const pdf = await buildPayslipPdf(await slipData(run, fresh, row, version, now));
    const stored = await saveFile(pdf);
    try {
      await sequelize.transaction(async (transaction) => {
        const slip = await Payslip.create(
          {
            payrollEmployeeId: row.id,
            version,
            status: 'PUBLISHED',
            storageKey: stored.storageKey,
            publishedByUserId: auth.user.id,
            publishedAt: now,
          },
          { transaction },
        );
        await recordAudit(
          {
            ...auditContext(req),
            action: 'PAYSLIP_PUBLISHED',
            resourceType: 'payslip',
            resourceId: slip.id,
            newValue: { employee: row.employee.employeeCode, periodMonth: run.periodMonth, version },
          },
          transaction,
        );
      });
    } catch (error) {
      await removeFile(stored.storageKey).catch(() => {});
      throw error;
    }
    published += 1;
  }
  return { published, already, skippedHold };
}

export async function withdrawPayslip(auth, payslipId, { reason }, req) {
  return sequelize.transaction(async (transaction) => {
    const slip = await Payslip.findByPk(payslipId, {
      include: [
        {
          model: PayrollEmployee,
          as: 'payrollEmployee',
          include: [
            { model: PayrollRun, as: 'run' },
            { model: Employee, as: 'employee', attributes: ['employeeCode'] },
          ],
        },
      ],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!slip) throw notFound();
    await requireEntityAccess(auth, slip.payrollEmployee.run.entityId);
    const scope = await getEmployeeScope(auth);
    if (!scope.all && !scope.employeeIds.includes(Number(slip.payrollEmployee.employeeId))) throw notFound();
    if (slip.status !== 'PUBLISHED') throw new AppError(409, 'WRONG_STATE', 'This payslip is already withdrawn.');
    await slip.update(
      { status: 'WITHDRAWN', withdrawnByUserId: auth.user.id, withdrawnAt: new Date(), withdrawReason: reason },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'PAYSLIP_WITHDRAWN',
        resourceType: 'payslip',
        resourceId: slip.id,
        newValue: {
          employee: slip.payrollEmployee.employee.employeeCode,
          periodMonth: slip.payrollEmployee.run.periodMonth,
          version: slip.version,
        },
        reason,
      },
      transaction,
    );
    return { id: Number(slip.id), status: 'WITHDRAWN' };
  });
}

/** Everyone in the month with their payslip versions and payment status. */
export async function runPayslips(auth, runId) {
  const { run } = await findRun(auth, runId);
  const scope = await getEmployeeScope(auth);
  const rows = await PayrollEmployee.findAll({
    where: { runId: run.id, ...(scope.all ? {} : { employeeId: scope.employeeIds }) },
    include: [
      { model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] },
      { model: Payslip, as: 'payslips' },
      { model: SalaryPayment, as: 'payment' },
    ],
  });
  return {
    run: { id: Number(run.id), periodMonth: run.periodMonth, status: run.status },
    rows: rows
      .map((r) => ({
        payrollEmployeeId: Number(r.id),
        employee: person(r.employee),
        netPay: r.netPay,
        onHold: r.onHold,
        payslips: r.payslips
          .map((p) => ({
            id: Number(p.id),
            version: p.version,
            status: p.status,
            publishedAt: p.publishedAt,
            withdrawnAt: p.withdrawnAt,
            withdrawReason: p.withdrawReason,
          }))
          .sort((a, b) => b.version - a.version),
        payment: presentPayment(r),
      }))
      .sort((a, b) => a.employee.displayName.localeCompare(b.employee.displayName)),
  };
}

export async function adminPayslipFile(auth, payslipId) {
  const slip = await Payslip.findByPk(payslipId, {
    include: [
      {
        model: PayrollEmployee,
        as: 'payrollEmployee',
        include: [
          { model: PayrollRun, as: 'run' },
          { model: Employee, as: 'employee', attributes: ['employeeCode'] },
        ],
      },
    ],
  });
  if (!slip) throw notFound();
  await requireEntityAccess(auth, slip.payrollEmployee.run.entityId);
  const scope = await getEmployeeScope(auth);
  if (!scope.all && !scope.employeeIds.includes(Number(slip.payrollEmployee.employeeId))) throw notFound();
  return fileInfo(slip);
}

const fileInfo = (slip) => ({
  storageKey: slip.storageKey,
  name: `payslip-${slip.payrollEmployee.employee.employeeCode}-${slip.payrollEmployee.run.periodMonth}-v${slip.version}.pdf`,
});

/* ---------------- Payment status (row 165) ---------------- */

function presentPayment(row) {
  const p = row.payment;
  return {
    status: p?.status ?? (row.onHold ? 'ON_HOLD' : 'PENDING'),
    paidAmount: p?.paidAmount ?? null,
    paidOn: p?.paidOn ?? null,
    reference: p?.reference ?? null,
    remarks: p?.remarks ?? null,
    updatedAt: p?.updatedAt ?? null,
  };
}

/** Records paid / pending / on hold for several people at once; the calculated salary never changes. */
export async function setPayments(auth, runId, body, req) {
  const { run, entity } = await findRun(auth, runId);
  assertFinal(run);
  if (body.status === 'PAID' && !body.paidOn) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
      { field: 'paidOn', message: 'Enter the payment date.' },
    ]);
  }
  const scope = await getEmployeeScope(auth);
  return sequelize.transaction(async (transaction) => {
    const rows = await PayrollEmployee.findAll({
      where: { runId: run.id, employeeId: body.employeeIds },
      include: [
        { model: SalaryPayment, as: 'payment' },
        { model: Employee, as: 'employee', attributes: ['employeeCode'] },
      ],
      transaction,
    });
    const visible = rows.filter((r) => scope.all || scope.employeeIds.includes(Number(r.employeeId)));
    if (visible.length !== body.employeeIds.length)
      throw new AppError(404, 'NOT_FOUND', 'Some people are not in this payroll.');
    for (const row of visible) {
      if (body.status === 'PAID' && row.onHold) {
        throw new AppError(
          409,
          'ON_HOLD',
          `The salary of ${row.employee.employeeCode} is on hold. Release the hold and recalculate before paying.`,
        );
      }
      const values = {
        status: body.status,
        paidAmount: body.status === 'PAID' ? (body.paidAmount ?? row.netPay) : null,
        paidOn: body.status === 'PAID' ? body.paidOn : null,
        reference: body.reference ?? null,
        remarks: body.remarks ?? null,
        updatedByUserId: auth.user.id,
      };
      if (row.payment) await row.payment.update(values, { transaction });
      else await SalaryPayment.create({ payrollEmployeeId: row.id, ...values }, { transaction });
    }
    await recordAudit(
      {
        ...auditContext(req),
        action: 'SALARY_PAYMENT_UPDATED',
        resourceType: 'payroll_run',
        resourceId: run.id,
        newValue: {
          entity: entity.code,
          periodMonth: run.periodMonth,
          status: body.status,
          people: visible.map((r) => r.employee.employeeCode),
          paidOn: body.paidOn ?? null,
          reference: body.reference ?? null,
        },
        reason: body.remarks ?? null,
      },
      transaction,
    );
    return { count: visible.length, status: body.status };
  });
}

/* ---------------- My payroll, my deductions, my payslips (rows 136–138) ---------------- */

const publishedOnly = { model: Payslip, as: 'payslips', where: { status: 'PUBLISHED' }, required: true };

/** The months of my payroll with a published payslip — never a draft (row 136). */
export async function myPayroll(auth) {
  const rows = await PayrollEmployee.findAll({
    where: { employeeId: auth.employee.id },
    include: [
      {
        model: PayrollRun,
        as: 'run',
        where: { status: ['APPROVED', 'LOCKED'] },
        include: [{ model: Entity, as: 'entity', attributes: ['id', 'code', 'name'] }],
      },
      publishedOnly,
      { model: SalaryPayment, as: 'payment' },
    ],
  });
  return rows
    .map((r) => ({
      id: Number(r.id),
      periodMonth: r.run.periodMonth,
      entity: { id: Number(r.run.entity.id), code: r.run.entity.code, name: r.run.entity.name },
      gross: r.gross,
      totalDeductions: r.totalDeductions,
      netPay: r.netPay,
      payableDays: r.payableDays,
      periodDays: r.periodDays,
      payslip: { id: Number(r.payslips[0].id), version: r.payslips[0].version, publishedAt: r.payslips[0].publishedAt },
      payment: { status: presentPayment(r).status, paidOn: r.payment?.paidOn ?? null },
    }))
    .sort((a, b) => b.periodMonth.localeCompare(a.periodMonth));
}

/** One month in detail: earnings, overtime / incentives, every deduction with its dates and rule (rows 136, 137). */
export async function myPayrollMonth(auth, payrollEmployeeId) {
  const row = await PayrollEmployee.findOne({
    where: { id: payrollEmployeeId, employeeId: auth.employee.id },
    include: [
      {
        model: PayrollRun,
        as: 'run',
        where: { status: ['APPROVED', 'LOCKED'] },
        include: [{ model: Entity, as: 'entity', attributes: ['code', 'name'] }],
      },
      publishedOnly,
      { model: SalaryPayment, as: 'payment' },
      { model: PayrollLine, as: 'lines', include: [{ model: SalaryComponent, as: 'component', attributes: ['code'] }] },
    ],
  });
  if (!row) throw notFound();
  const order = { EARNING: 0, DEDUCTION: 1, EMPLOYER: 2 };
  return {
    periodMonth: row.run.periodMonth,
    fromDate: row.run.fromDate,
    toDate: row.run.toDate,
    entity: { code: row.run.entity.code, name: row.run.entity.name },
    payableDays: row.payableDays,
    periodDays: row.periodDays,
    lopDays: row.lopDays,
    gross: row.gross,
    totalDeductions: row.totalDeductions,
    employerContributions: row.employerContributions,
    netPay: row.netPay,
    payment: presentPayment(row),
    payslip: { id: Number(row.payslips[0].id), version: row.payslips[0].version },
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
    deductionsByType: Object.entries(
      row.lines
        .filter((l) => l.lineType === 'DEDUCTION')
        .reduce((acc, l) => ({ ...acc, [l.sourceType]: round2((acc[l.sourceType] ?? 0) + l.amount) }), {}),
    ).map(([type, amount]) => ({ type, amount })),
  };
}

/** My published payslip file (row 138): only my own, only a published version. */
export async function myPayslipFile(auth, payslipId) {
  const slip = await Payslip.findOne({
    where: { id: payslipId, status: 'PUBLISHED' },
    include: [
      {
        model: PayrollEmployee,
        as: 'payrollEmployee',
        where: { employeeId: auth.employee.id },
        include: [
          { model: PayrollRun, as: 'run' },
          { model: Employee, as: 'employee', attributes: ['employeeCode'] },
        ],
      },
    ],
  });
  if (!slip) throw notFound();
  return fileInfo(slip);
}
