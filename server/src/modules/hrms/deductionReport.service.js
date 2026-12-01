import ExcelJS from 'exceljs';
import { buildTablePdf } from '../../services/tablePdf.js';
import { localDate } from '../../utils/workTime.js';
import { deductionsFor, monthsOfPeriod } from './attendanceDeductions.js';
import {
  adminPeople,
  countedDays,
  monthName,
  ownSections,
  periodText,
  presentEmployee,
  presentEntity,
  summaryRows,
} from './attendanceSummary.service.js';

/**
 * Deduction report (enhancement stage 2): per person and month — absent days and missed minutes (the same counting as
 * the attendance summary) beside the absence and time deductions of that payroll month (attendanceDeductions.js).
 * The employee dashboard card reads `myDeductions`, so the card and the report always show the same figures.
 */

const round2 = (n) => Math.round(n * 100) / 100;
const pad = (n) => String(n).padStart(2, '0');
const zero = () => ({ absentDays: 0, missedMinutes: 0, absenceDeduction: 0, timeDeduction: 0, totalDeduction: 0 });
const sum = (rows) =>
  rows.reduce((t, r) => {
    for (const k of Object.keys(t)) t[k] = round2(t[k] + r[k]);
    return t;
  }, zero());

/** Rows of one entity: attendance counts joined with the month's deductions. */
async function rowsFor(entity, period, people) {
  const { days } = await countedDays(entity, people, period.from, period.countedTo);
  const base = summaryRows(people, days);
  const today = localDate(new Date(), entity.timezone);
  const months = period.countedTo < period.from ? [] : monthsOfPeriod(period.from, period.countedTo);
  const deductions = await deductionsFor(
    entity,
    people.map((p) => Number(p.employee.id)),
    months,
    today,
  );
  return base.map((r) => {
    const d = deductions.get(`${r.employeeId}|${r.month}`);
    return {
      employeeId: r.employeeId,
      employeeCode: r.employeeCode,
      name: r.name,
      month: r.month,
      monthName: r.monthName,
      year: r.year,
      absentDays: r.absent,
      missedMinutes: r.missedMinutes,
      absenceDeduction: d?.absenceDeduction ?? 0,
      timeDeduction: d?.timeDeduction ?? 0,
      totalDeduction: d?.totalDeduction ?? 0,
      basis: d?.basis ?? 'NO_SETUP',
      items: d?.items ?? [],
      notes: d?.notes ?? [],
    };
  });
}

function group(rows, groupBy) {
  const groups = new Map();
  for (const r of rows) {
    const k = groupBy === 'month' ? r.month : r.employeeId;
    if (!groups.has(k)) {
      groups.set(k, {
        key: String(k),
        label: groupBy === 'month' ? monthName(r.month) : `${r.employeeCode} · ${r.name}`,
        month: groupBy === 'month' ? r.month : null,
        employee: groupBy === 'month' ? null : { id: r.employeeId, employeeCode: r.employeeCode, name: r.name },
        rows: [],
      });
    }
    groups.get(k).rows.push(r);
  }
  const list = [...groups.values()];
  if (groupBy === 'month') list.sort((a, b) => (a.month < b.month ? -1 : 1));
  let sr = 0;
  return list.map((g) => ({ ...g, rows: g.rows.map((r) => ({ ...r, sr: ++sr })), subtotal: sum(g.rows) }));
}

/** Admin: one entity, paged by employee; the grand total covers the whole selection. */
export async function deductionReport(auth, query, { paged = true } = {}) {
  const { entity, period, people } = await adminPeople(auth, query);
  const all = await rowsFor(entity, period, people);
  const page = paged ? (query.page ?? 1) : 1;
  const pageSize = paged ? (query.pageSize ?? 25) : people.length || 1;
  const onPage = new Set(people.slice((page - 1) * pageSize, page * pageSize).map((p) => Number(p.employee.id)));
  const groupBy = query.groupBy ?? 'employee';
  return {
    entity: presentEntity(entity),
    year: query.year,
    month: query.month ?? null,
    groupBy,
    employee: query.employeeId && people[0] ? presentEmployee(people[0].employee) : null,
    ...period,
    groups: group(
      all.filter((r) => onPage.has(r.employeeId)),
      groupBy,
    ),
    grandTotal: sum(all),
    hasEstimates: all.some((r) => r.basis === 'ESTIMATE'),
    meta: { page, pageSize, total: people.length },
  };
}

/** Employee: own rows only, grouped by month, one section per own entity. The dashboard card uses this too. */
export async function myDeductions(auth, query) {
  const sections = [];
  for (const { entity, period, people } of await ownSections(auth, query)) {
    const rows = await rowsFor(entity, period, people);
    if (rows.length === 0) continue;
    sections.push({ entity: presentEntity(entity), ...period, groups: group(rows, 'month'), grandTotal: sum(rows) });
  }
  return {
    year: query.year,
    month: query.month ?? null,
    sections,
    total: sum(sections.map((s) => s.grandTotal)),
    hasEstimates: sections.some((s) => s.groups.some((g) => g.rows.some((r) => r.basis === 'ESTIMATE'))),
  };
}

/* ---------------- Files ---------------- */

export const DEDUCTION_COLUMNS = [
  { key: 'sr', header: 'Sr', width: 0.5, align: 'right' },
  { key: 'employeeCode', header: 'Emp code', width: 1.1 },
  { key: 'name', header: 'Employee name', width: 2.2 },
  { key: 'monthName', header: 'Month', width: 1 },
  { key: 'year', header: 'Year', width: 0.6 },
  { key: 'absentDays', header: 'Absent days', width: 0.9, align: 'right' },
  { key: 'missedMinutes', header: 'Missed minutes', width: 1, align: 'right' },
  { key: 'absenceDeduction', header: 'Absence deduction', width: 1.1, align: 'right' },
  { key: 'timeDeduction', header: 'Time deduction', width: 1.1, align: 'right' },
  { key: 'totalDeduction', header: 'Total deduction', width: 1.1, align: 'right' },
  { key: 'basisLabel', header: 'Basis', width: 0.9 },
];
const BASIS = { FINAL: 'Final', ESTIMATE: 'Estimate', NO_SETUP: 'No payroll setup' };
const money = (n) => round2(n).toFixed(2);
const asLine = (r) => ({
  ...r,
  absenceDeduction: money(r.absenceDeduction),
  timeDeduction: money(r.timeDeduction),
  totalDeduction: money(r.totalDeduction),
  basisLabel: r.basis ? BASIS[r.basis] : null,
});
const totalLine = (label, t) => asLine({ _bold: true, employeeCode: label, ...t });

function flatten(sections) {
  const lines = [];
  for (const s of sections) {
    if (sections.length > 1) lines.push({ _bold: true, employeeCode: `Entity: ${s.entity.name}` });
    for (const g of s.groups) {
      lines.push({ _bold: true, employeeCode: g.label });
      lines.push(...g.rows.map(asLine));
      lines.push(totalLine('Subtotal', g.subtotal));
    }
    lines.push(totalLine(sections.length > 1 ? `Total · ${s.entity.code}` : 'Grand total', s.grandTotal));
  }
  return lines;
}

async function makeFile(format, { title, subtitle, lines, name }) {
  const footnote =
    'Estimate = the payroll calculation for a month whose payroll is not approved yet; Final = approved or locked payroll. Amounts are plain numbers.';
  if (format === 'pdf') {
    return {
      buffer: await buildTablePdf({ title, subtitle, columns: DEDUCTION_COLUMNS, rows: lines, footnote }),
      name: `${name}.pdf`,
      type: 'application/pdf',
    };
  }
  const book = new ExcelJS.Workbook();
  book.creator = 'OlivePulse';
  const sheet = book.addWorksheet('Deductions');
  sheet.addRow([title]).font = { bold: true, size: 13 };
  sheet.addRow([subtitle]);
  sheet.addRow([]);
  sheet.addRow(DEDUCTION_COLUMNS.map((c) => c.header)).font = { bold: true };
  sheet.columns.forEach((col, i) => {
    col.width = Math.max(10, (DEDUCTION_COLUMNS[i]?.header.length ?? 8) + 4);
  });
  sheet.getColumn(2).width = 26;
  sheet.getColumn(3).width = 28;
  sheet.views = [{ state: 'frozen', ySplit: 4 }];
  for (const line of lines) {
    const row = sheet.addRow(
      DEDUCTION_COLUMNS.map((c) => {
        const v = line[c.key];
        return c.key.endsWith('Deduction') && v != null ? Number(v) : (v ?? null);
      }),
    );
    if (line._bold) row.font = { bold: true };
  }
  for (const key of ['absenceDeduction', 'timeDeduction', 'totalDeduction']) {
    sheet.getColumn(DEDUCTION_COLUMNS.findIndex((c) => c.key === key) + 1).numFmt = '#,##0.00';
  }
  sheet.addRow([]);
  sheet.addRow([footnote]);
  return {
    buffer: Buffer.from(await book.xlsx.writeBuffer()),
    name: `${name}.xlsx`,
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}

const fileName = (base, r, code) => `${base}-${code}-${r.year}${r.month ? `-${pad(r.month)}` : ''}`;

export async function deductionReportFile(auth, query, format) {
  const r = await deductionReport(auth, query, { paged: false });
  return makeFile(format, {
    title: `Deduction report · ${r.entity.name}`,
    subtitle: periodText(r, r.entity.timezone),
    lines: flatten([r]),
    name: fileName('deductions', r, r.entity.code),
  });
}

export async function myDeductionsFile(auth, query, format) {
  const r = await myDeductions(auth, query);
  const one = r.sections.length === 1 ? r.sections[0] : null;
  return makeFile(format, {
    title: `My deductions${one ? ` · ${one.entity.name}` : ''}`,
    subtitle: periodText({ ...r, countedTo: one?.countedTo }),
    lines: flatten(r.sections),
    name: fileName('my-deductions', r, one?.entity.code ?? 'all'),
  });
}
