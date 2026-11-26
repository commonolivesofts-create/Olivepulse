import ExcelJS from 'exceljs';
import { Op } from 'sequelize';
import { Employee, PayrollEmployee, PayrollLine, PayrollRun, StatutoryRule } from '../../database/models/index.js';
import { getEmployeeScope } from '../../services/scope.service.js';
import { buildTablePdf } from '../../services/tablePdf.js';
import { AppError } from '../../utils/AppError.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';

/**
 * Stage 14B — payroll reports from approved or locked payroll only (draft figures are never reported as final):
 *   deduction report by type and month (row 178) and statutory contribution report (row 179).
 */

export const REPORTED_RUNS = ['APPROVED', 'LOCKED'];
export const DEDUCTION_TYPES = [
  { key: 'LOP', header: 'Loss of pay' },
  { key: 'ATTENDANCE_PENALTY', header: 'Attendance penalties' },
  { key: 'PENALTY', header: 'Manual penalties' },
  { key: 'ADJUSTMENT', header: 'Adjustments' },
  { key: 'LOAN', header: 'Loan recovery' },
  { key: 'STATUTORY', header: 'Statutory' },
  { key: 'STRUCTURE', header: 'Fixed deductions' },
];
const round2 = (n) => Math.round(n * 100) / 100;
const money = (n) => round2(n).toFixed(2);

async function linesFor(auth, { entityId, from, to }, where) {
  const entity = await requireEntityAccess(auth, entityId);
  if (from > to) throw new AppError(400, 'VALIDATION_ERROR', 'The first month must not be after the last.');
  const scope = await getEmployeeScope(auth);
  const runs = await PayrollRun.findAll({
    where: { entityId: entity.id, status: REPORTED_RUNS, periodMonth: { [Op.between]: [from, to] } },
  });
  const runMonth = new Map(runs.map((r) => [Number(r.id), r.periodMonth]));
  const lines = runs.length
    ? await PayrollLine.findAll({
        where,
        include: [
          {
            model: PayrollEmployee,
            as: 'payrollEmployee',
            required: true,
            attributes: ['id', 'runId', 'employeeId'],
            where: {
              runId: runs.map((r) => r.id),
              ...(scope.all ? {} : { employeeId: scope.employeeIds }),
            },
            include: [{ model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] }],
          },
        ],
      })
    : [];
  return { entity, lines, runMonth, months: [...new Set(runs.map((r) => r.periodMonth))].sort() };
}

/** Per person and month: every deduction by type, with the total (row 178). */
export async function deductionReport(auth, query) {
  const { entity, lines, runMonth, months } = await linesFor(auth, query, { lineType: 'DEDUCTION' });
  const rows = new Map();
  for (const l of lines) {
    const pe = l.payrollEmployee;
    const month = runMonth.get(Number(pe.runId));
    const key = `${month}|${pe.employeeId}`;
    const row = rows.get(key) ?? {
      month,
      employeeId: Number(pe.employeeId),
      employeeCode: pe.employee.employeeCode,
      name: pe.employee.displayName,
      ...Object.fromEntries(DEDUCTION_TYPES.map((t) => [t.key, 0])),
      total: 0,
      items: [],
    };
    const type = DEDUCTION_TYPES.some((t) => t.key === l.sourceType) ? l.sourceType : 'STRUCTURE';
    row[type] = round2(row[type] + Number(l.amount));
    row.total = round2(row.total + Number(l.amount));
    row.items.push({ type: l.sourceType, label: l.label, amount: money(Number(l.amount)), source: l.sourceRef });
    rows.set(key, row);
  }
  const list = [...rows.values()].sort((a, b) => a.month.localeCompare(b.month) || a.name.localeCompare(b.name));
  const totals = Object.fromEntries(
    [...DEDUCTION_TYPES.map((t) => t.key), 'total'].map((k) => [k, round2(list.reduce((s, r) => s + r[k], 0))]),
  );
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    from: query.from,
    to: query.to,
    months,
    rows: list,
    totals,
  };
}

/** Per month, statutory rule and person: the base, the employee share and the employer share (row 179). */
export async function statutoryReport(auth, query) {
  const { entity, lines, runMonth, months } = await linesFor(auth, query, { sourceType: 'STATUTORY' });
  const ruleIds = [...new Set(lines.map((l) => Number(String(l.sourceRef).split(':')[1])).filter(Boolean))];
  const rules = new Map(
    (ruleIds.length ? await StatutoryRule.findAll({ where: { id: ruleIds } }) : []).map((r) => [Number(r.id), r]),
  );
  const rows = new Map();
  for (const l of lines) {
    const [ruleType, ruleId, share] = String(l.sourceRef).split(':');
    const pe = l.payrollEmployee;
    const month = runMonth.get(Number(pe.runId));
    const key = `${month}|${ruleId}|${pe.employeeId}`;
    const row = rows.get(key) ?? {
      month,
      ruleType,
      rule: rules.get(Number(ruleId))?.name ?? ruleType,
      employeeId: Number(pe.employeeId),
      employeeCode: pe.employee.employeeCode,
      name: pe.employee.displayName,
      base: l.basisJson?.base != null ? Number(l.basisJson.base) : null,
      employee: 0,
      employer: 0,
    };
    if (share === 'ER') row.employer = round2(row.employer + Number(l.amount));
    else row.employee = round2(row.employee + Number(l.amount));
    if (row.base == null && l.basisJson?.base != null) row.base = Number(l.basisJson.base);
    rows.set(key, row);
  }
  const list = [...rows.values()]
    .map((r) => ({ ...r, total: round2(r.employee + r.employer) }))
    .sort((a, b) => a.month.localeCompare(b.month) || a.rule.localeCompare(b.rule) || a.name.localeCompare(b.name));
  const byRule = new Map();
  for (const r of list) {
    const k = `${r.month}|${r.rule}`;
    const t = byRule.get(k) ?? { month: r.month, rule: r.rule, people: 0, employee: 0, employer: 0 };
    t.people += 1;
    t.employee = round2(t.employee + r.employee);
    t.employer = round2(t.employer + r.employer);
    byRule.set(k, t);
  }
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    from: query.from,
    to: query.to,
    months,
    rows: list,
    summary: [...byRule.values()].map((t) => ({ ...t, total: round2(t.employee + t.employer) })),
  };
}

/* ---------------- Files (Excel, PDF) ---------------- */

const DEDUCTION_COLUMNS = [
  { key: 'month', header: 'Month', width: 0.9 },
  { key: 'employeeCode', header: 'Code', width: 0.9 },
  { key: 'name', header: 'Name', width: 2.2 },
  ...DEDUCTION_TYPES.map((t) => ({ key: t.key, header: t.header, width: 1, align: 'right' })),
  { key: 'total', header: 'Total', width: 1, align: 'right' },
];
const STATUTORY_COLUMNS = [
  { key: 'month', header: 'Month', width: 0.9 },
  { key: 'rule', header: 'Rule', width: 1.6 },
  { key: 'employeeCode', header: 'Code', width: 0.9 },
  { key: 'name', header: 'Name', width: 2.2 },
  { key: 'base', header: 'Base', width: 1, align: 'right' },
  { key: 'employee', header: 'Employee share', width: 1.1, align: 'right' },
  { key: 'employer', header: 'Employer share', width: 1.1, align: 'right' },
  { key: 'total', header: 'Total', width: 1, align: 'right' },
];
const asMoney = (row, keys) => ({
  ...row,
  ...Object.fromEntries(keys.map((k) => [k, row[k] == null ? '' : money(row[k])])),
});

async function xlsx(sheets) {
  const book = new ExcelJS.Workbook();
  book.creator = 'OlivePulse';
  for (const { name, columns, rows } of sheets) {
    const sheet = book.addWorksheet(name);
    sheet.columns = columns.map((c) => ({ header: c.header, key: c.key, width: Math.max(10, c.header.length + 4) }));
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    for (const row of rows) sheet.addRow(row);
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}

export async function deductionReportFile(auth, query, format) {
  const r = await deductionReport(auth, query);
  const name = `deductions-${r.entity.code}-${r.from}-${r.to}`;
  const keys = [...DEDUCTION_TYPES.map((t) => t.key), 'total'];
  if (format === 'pdf') {
    return {
      buffer: await buildTablePdf({
        title: `Deduction report · ${r.entity.name}`,
        subtitle: `${r.from} to ${r.to} · approved and locked payroll only · amounts in rupees`,
        columns: DEDUCTION_COLUMNS,
        rows: r.rows.map((row) => asMoney(row, keys)),
        totals: asMoney({ month: 'Total', ...r.totals }, keys),
      }),
      name: `${name}.pdf`,
      type: 'application/pdf',
    };
  }
  const detail = r.rows.flatMap((row) =>
    row.items.map((i) => ({ month: row.month, employeeCode: row.employeeCode, name: row.name, ...i })),
  );
  return {
    buffer: await xlsx([
      { name: 'Deductions', columns: DEDUCTION_COLUMNS, rows: r.rows },
      {
        name: 'Detail',
        columns: [
          { key: 'month', header: 'Month' },
          { key: 'employeeCode', header: 'Code' },
          { key: 'name', header: 'Name' },
          { key: 'type', header: 'Type' },
          { key: 'label', header: 'Deduction' },
          { key: 'amount', header: 'Amount' },
          { key: 'source', header: 'Source reference' },
        ],
        rows: detail,
      },
    ]),
    name: `${name}.xlsx`,
  };
}

export async function statutoryReportFile(auth, query, format) {
  const r = await statutoryReport(auth, query);
  const name = `statutory-${r.entity.code}-${r.from}-${r.to}`;
  const keys = ['base', 'employee', 'employer', 'total'];
  if (format === 'pdf') {
    const totals = {
      month: 'Total',
      employee: r.rows.reduce((s, x) => s + x.employee, 0),
      employer: r.rows.reduce((s, x) => s + x.employer, 0),
    };
    totals.total = totals.employee + totals.employer;
    return {
      buffer: await buildTablePdf({
        title: `Statutory contribution report · ${r.entity.name}`,
        subtitle: `${r.from} to ${r.to} · approved and locked payroll only · amounts in rupees`,
        columns: STATUTORY_COLUMNS,
        rows: r.rows.map((row) => asMoney(row, keys)),
        totals: asMoney({ ...totals, base: null }, keys),
        footnote:
          'Rates and rules are those set up in Payroll setup; confirm them for your jurisdiction before filing.',
      }),
      name: `${name}.pdf`,
      type: 'application/pdf',
    };
  }
  return {
    buffer: await xlsx([
      {
        name: 'Summary',
        columns: [
          { key: 'month', header: 'Month' },
          { key: 'rule', header: 'Rule' },
          { key: 'people', header: 'People' },
          { key: 'employee', header: 'Employee share' },
          { key: 'employer', header: 'Employer share' },
          { key: 'total', header: 'Total' },
        ],
        rows: r.summary,
      },
      { name: 'People', columns: STATUTORY_COLUMNS, rows: r.rows },
    ]),
    name: `${name}.xlsx`,
  };
}
