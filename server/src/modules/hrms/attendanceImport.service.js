import ExcelJS from 'exceljs';
import {
  sequelize,
  AttendanceImportBatch,
  AttendanceImportRow,
  AttendancePunch,
  Employee,
  EmployeeEntityAssignment,
  User,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { getEmployeeScope, isInScope } from '../../services/scope.service.js';
import { AppError } from '../../utils/AppError.js';
import { addDays, isValidDate, localDate, zonedToUtc } from '../../utils/workTime.js';
import { activePunches, recalcWithRevision } from './attendanceDays.service.js';
import { requireEntityAccess } from './hrms.service.js';
import { entityEmployees } from './schedule.service.js';

/**
 * Excel attendance import (spreadsheet rows 103–106): template → upload and check (nothing applied) → submit →
 * approve (valid rows applied one by one, through the same calculation as manual entry) or reject. Every row is kept
 * with its result, so rejected and failed rows can be corrected and uploaded again.
 */

export const MAX_ROWS = 2000;
const HEADERS = ['Employee code', 'Date (YYYY-MM-DD)', 'In (HH:MM)', 'Out (HH:MM)', 'Out next day (Y/N)', 'Reason'];
const covers = (row, date) => row.effectiveFrom <= date && (row.effectiveTo === null || row.effectiveTo >= date);
const pad = (n) => String(n).padStart(2, '0');

/** A cell as plain text, whatever Excel stored (text, number, rich text, formula result). */
function text(value) {
  if (value == null) return '';
  if (value instanceof Date) return value;
  if (typeof value === 'object') {
    if ('result' in value) return text(value.result);
    if ('richText' in value) return value.richText.map((p) => p.text).join('');
    if ('text' in value) return String(value.text);
  }
  return String(value).trim();
}

/** 'YYYY-MM-DD' from a cell (a typed date, or text), or null. */
export function readDate(value) {
  const v = text(value);
  if (v instanceof Date) return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v);
  if (!m) return null;
  const date = `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  return isValidDate(date) ? date : null;
}

/** 'HH:MM' from a cell (a typed time, a day fraction, or text such as 9:05), or null. */
export function readTime(value) {
  const v = text(value);
  if (v instanceof Date) return `${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}`;
  if (typeof value === 'number' && value >= 0 && value < 1) {
    const minutes = Math.round(value * 1440);
    return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
  }
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(v);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${pad(m[1])}:${m[2]}`;
}

const readYes = (value) => /^(y|yes|1|true)$/i.test(String(text(value)));

/** The template (row 103): the attendance sheet, how to fill it, and the people of the entity in the user's scope. */
export async function buildTemplate(auth, { entityId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const today = localDate(new Date(), entity.timezone);
  const people = await entityEmployees(auth, entity, addDays(today, -366), today);
  const book = new ExcelJS.Workbook();
  book.creator = 'OlivePulse';

  const sheet = book.addWorksheet('Attendance');
  sheet.columns = HEADERS.map((header, i) => ({ header, width: [16, 20, 12, 12, 20, 48][i] }));
  sheet.getRow(1).font = { bold: true };
  // Text columns, so Excel does not turn dates and times into its own numbers.
  for (const col of [1, 2, 3, 4, 5, 6]) sheet.getColumn(col).numFmt = '@';
  sheet.views = [{ state: 'frozen', ySplit: 1 }];

  const help = book.addWorksheet('How to fill');
  help.getColumn(1).width = 110;
  [
    `Entity: ${entity.name} (${entity.code}). Times are local time in ${entity.timezone}.`,
    'One row per person and day, with the IN and OUT time of that day. Both times are required.',
    'Date: YYYY-MM-DD, e.g. 2026-11-02. Future dates are refused.',
    'In / Out: 24-hour HH:MM, e.g. 09:05 and 17:30.',
    'Out next day: Y when the OUT is after midnight (night shift); the date is always the day the shift started.',
    'Reason: why the punches are missing (e.g. device down). Empty = the reason given when uploading.',
    'A day that already has attendance is not overwritten: correct it on the day page instead.',
    'Rows are checked when uploaded; nothing is applied until the file is submitted and approved.',
    `At most ${MAX_ROWS} rows per file.`,
  ].forEach((line) => help.addRow([line]));

  const list = book.addWorksheet('People');
  list.columns = [
    { header: 'Employee code', width: 16 },
    { header: 'Name', width: 36 },
  ];
  list.getRow(1).font = { bold: true };
  for (const { employee } of people) list.addRow([employee.employeeCode, employee.displayName]);

  return { buffer: Buffer.from(await book.xlsx.writeBuffer()), name: `attendance-template-${entity.code}.xlsx` };
}

/** Reads the 'Attendance' sheet (or the first sheet) into raw rows; blank rows are skipped. */
async function readSheet(buffer) {
  const book = new ExcelJS.Workbook();
  try {
    await book.xlsx.load(buffer);
  } catch {
    throw new AppError(400, 'FILE_INVALID', 'This is not an Excel file (.xlsx). Use the downloaded template.');
  }
  const sheet = book.getWorksheet('Attendance') ?? book.worksheets[0];
  if (!sheet) throw new AppError(400, 'FILE_INVALID', 'The file has no sheet.');
  const rows = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNo) => {
    if (rowNo === 1) return;
    const cells = [1, 2, 3, 4, 5, 6].map((c) => row.getCell(c).value);
    if (cells.every((v) => text(v) === '')) return;
    rows.push({ rowNo, cells });
  });
  if (rows.length === 0) throw new AppError(400, 'FILE_EMPTY', 'The file has no attendance rows.');
  if (rows.length > MAX_ROWS) {
    throw new AppError(400, 'FILE_TOO_LONG', `The file has ${rows.length} rows; at most ${MAX_ROWS} per file.`);
  }
  return rows;
}

/**
 * Checks every row (row 104) and saves the batch as VALIDATED. Results: VALID, INVALID (with the reason),
 * DUPLICATE (the same person and date earlier in the file) or CONFLICT (the day already has attendance).
 */
export async function uploadBatch(auth, { entityId, uploadReason, file }, req) {
  const entity = await requireEntityAccess(auth, entityId);
  const raw = await readSheet(file.buffer);
  const today = localDate(new Date(), entity.timezone);
  const scope = await getEmployeeScope(auth);
  const codes = [...new Set(raw.map((r) => String(text(r.cells[0]))).filter(Boolean))];
  const employees = await Employee.findAll({
    where: { employeeCode: codes },
    attributes: ['id', 'employeeCode', 'status'],
  });
  const byCode = new Map(employees.map((e) => [e.employeeCode.toUpperCase(), e]));
  const memberships = await EmployeeEntityAssignment.findAll({
    where: { entityId: entity.id, employeeId: employees.map((e) => e.id) },
  });

  const seen = new Set();
  const checked = [];
  for (const { rowNo, cells } of raw) {
    const code = String(text(cells[0]));
    const row = {
      rowNo,
      employeeCode: code.slice(0, 30) || '(empty)',
      reason: String(text(cells[5])).slice(0, 500) || null,
    };
    const fail = (message, result = 'INVALID') => checked.push({ ...row, result, errorMessage: message });
    const employee = byCode.get(code.toUpperCase());
    const date = readDate(cells[1]);
    const inTime = readTime(cells[2]);
    const outTime = readTime(cells[3]);
    if (employee) row.employeeId = employee.id;
    if (date) row.attendanceDate = date;

    if (!code) fail('Employee code is empty.');
    else if (!employee || !isInScope(scope, employee.id)) fail(`No employee with code ${code} that you may manage.`);
    else if (employee.status !== 'ACTIVE') fail(`${code} is inactive.`);
    else if (!date) fail(`Date "${text(cells[1])}" is not a date like 2026-11-02.`);
    else if (date > today) fail('The date is in the future.');
    else if (!memberships.some((m) => Number(m.employeeId) === Number(employee.id) && covers(m, date))) {
      fail(`${code} is not assigned to ${entity.code} on ${date}.`);
    } else if (!inTime) fail(`In "${text(cells[2])}" is not a time like 09:05.`);
    else if (!outTime) fail(`Out "${text(cells[3])}" is not a time like 17:30.`);
    else {
      const inAt = zonedToUtc(date, inTime, entity.timezone);
      const outAt = zonedToUtc(readYes(cells[4]) ? addDays(date, 1) : date, outTime, entity.timezone);
      if (outAt <= inAt) {
        fail('Out must be after In. Put Y in "Out next day" when it is after midnight.');
        continue;
      }
      const key = `${employee.id}|${date}`;
      if (seen.has(key)) {
        fail('The same person and date appear earlier in the file.', 'DUPLICATE');
        continue;
      }
      seen.add(key);
      const existing = await activePunches(employee.id, entity.id, date);
      if (existing.length > 0) {
        checked.push({
          ...row,
          inAt,
          outAt,
          result: 'CONFLICT',
          errorMessage: 'This day already has attendance. Correct it on the day page instead.',
        });
        continue;
      }
      checked.push({ ...row, inAt, outAt, result: 'VALID', errorMessage: null });
    }
  }

  const count = (r) => checked.filter((c) => c.result === r).length;
  const batch = await sequelize.transaction(async (transaction) => {
    const created = await AttendanceImportBatch.create(
      {
        entityId: entity.id,
        uploadedByUserId: auth.user.id,
        originalName: file.originalname.slice(0, 255),
        status: 'VALIDATED',
        uploadReason,
        totalRows: checked.length,
        validRows: count('VALID'),
        invalidRows: count('INVALID'),
        duplicateRows: count('DUPLICATE'),
        conflictRows: count('CONFLICT'),
      },
      { transaction },
    );
    await AttendanceImportRow.bulkCreate(
      checked.map((c) => ({ ...c, batchId: created.id })),
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'ATTENDANCE_IMPORT_UPLOADED',
        resourceType: 'attendance_import',
        resourceId: created.id,
        newValue: { entity: entity.code, file: created.originalName, rows: checked.length, valid: count('VALID') },
        reason: uploadReason,
      },
      transaction,
    );
    return created;
  });
  return getBatch(auth, batch.id);
}

const userName = (as) => ({
  model: User,
  as,
  attributes: ['id'],
  include: [{ model: Employee, as: 'employee', attributes: ['displayName'] }],
});

function presentBatch(b) {
  return {
    id: Number(b.id),
    entityId: Number(b.entityId),
    originalName: b.originalName,
    status: b.status,
    uploadReason: b.uploadReason,
    uploadedBy: b.uploadedBy?.employee?.displayName ?? null,
    uploadedByUserId: Number(b.uploadedByUserId),
    createdAt: b.createdAt,
    totals: {
      total: b.totalRows,
      valid: b.validRows,
      invalid: b.invalidRows,
      duplicate: b.duplicateRows,
      conflict: b.conflictRows,
    },
    decidedBy: b.decidedBy?.employee?.displayName ?? null,
    decidedAt: b.decidedAt,
    decisionRemark: b.decisionRemark,
  };
}

async function findBatch(auth, id, transaction) {
  // With a transaction the row is locked without joins: "FOR UPDATE OF <table>" is MySQL-8-only (not MariaDB 10.4).
  const batch = await AttendanceImportBatch.findByPk(id, {
    include: transaction ? [] : [userName('uploadedBy'), userName('decidedBy')],
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  });
  if (!batch) throw new AppError(404, 'NOT_FOUND', 'Import not found.');
  await requireEntityAccess(auth, batch.entityId);
  return batch;
}

export async function listBatches(auth, { entityId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const rows = await AttendanceImportBatch.findAll({
    where: { entityId: entity.id },
    include: [userName('uploadedBy'), userName('decidedBy')],
    order: [['id', 'DESC']],
    limit: 200,
  });
  return rows.map(presentBatch);
}

export async function getBatch(auth, id) {
  const batch = await findBatch(auth, id);
  const rows = await AttendanceImportRow.findAll({ where: { batchId: batch.id }, order: [['rowNo', 'ASC']] });
  return {
    ...presentBatch(batch),
    rows: rows.map((r) => ({
      id: Number(r.id),
      rowNo: r.rowNo,
      employeeCode: r.employeeCode,
      employeeId: r.employeeId ? Number(r.employeeId) : null,
      attendanceDate: r.attendanceDate,
      inAt: r.inAt,
      outAt: r.outAt,
      reason: r.reason,
      result: r.result,
      errorMessage: r.errorMessage,
    })),
  };
}

/** VALIDATED → SUBMITTED (row 105): the uploader asks for approval. */
export async function submitBatch(auth, id, req) {
  await sequelize.transaction(async (transaction) => {
    const batch = await findBatch(auth, id, transaction);
    if (batch.status !== 'VALIDATED') throw new AppError(409, 'WRONG_STATE', 'Only a checked file can be submitted.');
    if (batch.validRows === 0) throw new AppError(409, 'NOTHING_VALID', 'The file has no valid rows to submit.');
    await batch.update({ status: 'SUBMITTED' }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'ATTENDANCE_IMPORT_SUBMITTED',
        resourceType: 'attendance_import',
        resourceId: batch.id,
      },
      transaction,
    );
  });
  return getBatch(auth, id);
}

/**
 * Approve or reject a submitted file (row 105). Approving applies the valid rows one by one (each in its own
 * transaction, so one failure never undoes the others): the IN and OUT become IMPORT punches, the day is calculated
 * with the same service as manual entry and gets a history entry. A day that got attendance after the upload is not
 * overwritten (CONFLICT). The rows stay as the record of what happened.
 */
export async function decideBatch(auth, id, { decision, remark }, req) {
  const batch = await sequelize.transaction(async (transaction) => {
    const row = await findBatch(auth, id, transaction);
    if (row.status !== 'SUBMITTED') throw new AppError(409, 'WRONG_STATE', 'Only a submitted file can be decided.');
    await row.update(
      {
        status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        decidedByUserId: auth.user.id,
        decidedAt: new Date(),
        decisionRemark: remark ?? null,
      },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: decision === 'APPROVE' ? 'ATTENDANCE_IMPORT_APPROVED' : 'ATTENDANCE_IMPORT_REJECTED',
        resourceType: 'attendance_import',
        resourceId: row.id,
        reason: remark ?? null,
      },
      transaction,
    );
    return row;
  });
  if (decision !== 'APPROVE') return getBatch(auth, id);

  const rows = await AttendanceImportRow.findAll({
    where: { batchId: batch.id, result: 'VALID' },
    order: [['rowNo', 'ASC']],
  });
  for (const r of rows) {
    try {
      await sequelize.transaction(async (transaction) => {
        await Employee.findByPk(r.employeeId, { transaction, lock: transaction.LOCK.UPDATE });
        const existing = await activePunches(r.employeeId, batch.entityId, r.attendanceDate, transaction);
        if (existing.length > 0) {
          await r.update(
            { result: 'CONFLICT', errorMessage: 'The day got attendance after the upload; it was not overwritten.' },
            { transaction },
          );
          return;
        }
        await AttendancePunch.bulkCreate(
          [
            { at: r.inAt, type: 'IN' },
            { at: r.outAt, type: 'OUT' },
          ].map((p) => ({
            employeeId: r.employeeId,
            entityId: batch.entityId,
            attendanceDate: r.attendanceDate,
            punchAt: p.at,
            punchType: p.type,
            source: 'IMPORT',
            importRowId: r.id,
            createdByUserId: batch.uploadedByUserId,
          })),
          { transaction },
        );
        await recalcWithRevision({
          entityId: Number(batch.entityId),
          employeeId: Number(r.employeeId),
          date: r.attendanceDate,
          action: 'CORRECT',
          reason: `Excel import #${batch.id}: ${r.reason ?? batch.uploadReason}`.slice(0, 500),
          req,
          transaction,
          manualOverride: true,
        });
        await r.update({ result: 'APPLIED', errorMessage: null }, { transaction });
      });
    } catch (error) {
      const locked = error.code === 'MONTH_LOCKED';
      if (!locked) req.log?.error({ err: error, rowId: r.id }, 'Attendance import row failed');
      await r.update({
        result: 'FAILED',
        errorMessage: locked ? error.message : 'Could not be applied. Enter this day by hand.',
      });
    }
  }
  await AttendanceImportBatch.update({ status: 'APPLIED' }, { where: { id: batch.id } });
  return getBatch(auth, id);
}

/** Rows that were not applied, as an Excel file in the template's layout plus the problem (row 106). */
export async function buildErrorReport(auth, id) {
  const batch = await findBatch(auth, id);
  const entity = await requireEntityAccess(auth, batch.entityId);
  const rows = await AttendanceImportRow.findAll({
    where: { batchId: batch.id, result: ['INVALID', 'DUPLICATE', 'CONFLICT', 'FAILED'] },
    order: [['rowNo', 'ASC']],
  });
  const local = (instant) => (instant ? localDate(instant, entity.timezone) : '');
  const time = (instant) =>
    instant
      ? new Intl.DateTimeFormat('en-GB', {
          timeZone: entity.timezone,
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }).format(instant)
      : '';
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Attendance');
  sheet.columns = [...HEADERS, 'Row in the file', 'Result', 'Problem'].map((header) => ({ header, width: 20 }));
  sheet.getRow(1).font = { bold: true };
  for (const col of [1, 2, 3, 4, 5, 6]) sheet.getColumn(col).numFmt = '@';
  for (const r of rows) {
    sheet.addRow([
      r.employeeCode,
      r.attendanceDate ?? '',
      time(r.inAt),
      time(r.outAt),
      r.outAt && r.attendanceDate && local(r.outAt) > r.attendanceDate ? 'Y' : '',
      r.reason ?? '',
      r.rowNo,
      r.result,
      r.errorMessage ?? '',
    ]);
  }
  return { buffer: Buffer.from(await book.xlsx.writeBuffer()), name: `attendance-import-${batch.id}-problems.xlsx` };
}
