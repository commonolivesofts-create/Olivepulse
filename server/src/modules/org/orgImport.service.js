import ExcelJS from 'exceljs';
import { z } from 'zod';
import { sequelize, Department, Employee, EmployeeEntityAssignment } from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { AppError } from '../../utils/AppError.js';
import { isValidDate } from '../../utils/workTime.js';
import { insertEmployee } from '../employees/employees.service.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';
import { createMaster } from './orgMasters.service.js';

/**
 * Stage 11D — Excel / CSV import of organisation lists and employees (row 23). Every file is checked by running the
 * real "create" of each row inside one database transaction: a preview always rolls back, an import commits only
 * when every row is valid (all or nothing). So the preview finds exactly what the import would do, including
 * duplicates inside the file and references to rows earlier in the same file.
 */
export const MAX_ROWS = 1000;

const code = (label) => ({ key: 'code', header: `${label} code`, required: true });
const name = { key: 'name', header: 'Name', required: true };
export const IMPORT_TYPES = {
  locations: { label: 'Locations', columns: [code('Location'), name, { key: 'address', header: 'Address' }] },
  departments: {
    label: 'Departments',
    columns: [
      code('Department'),
      name,
      { key: 'parentCode', header: 'Parent department code' },
      { key: 'managerCode', header: 'Manager employee code' },
    ],
  },
  designations: {
    label: 'Designations',
    columns: [code('Designation'), name, { key: 'departmentCode', header: 'Department code' }],
  },
  'employee-types': { label: 'Employee types', columns: [code('Employee type'), name] },
  grades: { label: 'Grades', columns: [code('Grade'), name, { key: 'description', header: 'Description' }] },
  'cost-centers': { label: 'Cost centres', columns: [code('Cost centre'), name] },
  employees: {
    label: 'Employees',
    columns: [
      { key: 'employeeCode', header: 'Employee code (empty = next number)' },
      { key: 'firstName', header: 'First name', required: true },
      { key: 'lastName', header: 'Last name', required: true },
      { key: 'email', header: 'Work email', required: true },
      { key: 'phone', header: 'Phone' },
      { key: 'jobTitle', header: 'Job title' },
      { key: 'roleCode', header: 'Role (EMPLOYEE / MANAGER / ADMIN / HR_ADMIN / PAYROLL_ADMIN)' },
      { key: 'managerCode', header: 'Manager employee code' },
      { key: 'joiningDate', header: 'Joining date (YYYY-MM-DD)', required: true },
    ],
  },
};

const HELP = {
  common: [
    'Fill one row per record under the headings of the first sheet. Do not change or reorder the headings.',
    'Columns marked * are required. Codes may use letters, digits, dot, dash and underscore; they are saved in capitals.',
    `At most ${MAX_ROWS} rows per file. You can also save the sheet as CSV (UTF-8) and upload that.`,
    'Upload the file and check the preview first. Nothing is saved until you confirm, and then only when every row is valid.',
  ],
  departments: ['A parent department or a designation’s department may be one listed earlier in the same file.'],
  employees: [
    'The manager must already exist or be listed earlier in the file, and must have the Manager or Admin role.',
    'Every person is assigned to the chosen entity (primary) from the joining date.',
    'No invitation emails are sent by the import. Send them from each employee’s page ("Resend invitation").',
  ],
};

const fail = (field, message) => new AppError(400, 'VALIDATION_ERROR', message, [{ field, message }]);

function typeOf(type) {
  const t = IMPORT_TYPES[type];
  if (!t) throw new AppError(400, 'VALIDATION_ERROR', 'Choose what to import.');
  return t;
}

function checkPermission(auth, type) {
  const needed = type === 'employees' ? ['employees.create', 'entities.manage'] : ['org_masters.manage'];
  if (!needed.every((p) => auth.permissions.has(p))) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to import this list.');
  }
}

/** A cell as plain trimmed text (dates as YYYY-MM-DD), whatever Excel stored. */
function cellText(value) {
  if (value == null) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if ('result' in value) return cellText(value.result);
    if ('richText' in value)
      return value.richText
        .map((p) => p.text)
        .join('')
        .trim();
    if ('text' in value) return String(value.text).trim();
  }
  return String(value).trim();
}

/** Minimal CSV reader: commas, quotes with "" inside, CRLF or LF line ends. */
export function parseCsv(textValue) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < textValue.length; i += 1) {
    const ch = textValue[i];
    if (quoted) {
      if (ch === '"' && textValue[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && textValue[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** The rows of an .xlsx (first sheet) or a UTF-8 .csv file, without the heading row and blank rows. */
async function readRows(file, width) {
  const isXlsx = file.buffer.subarray(0, 2).toString('latin1') === 'PK';
  let table;
  if (isXlsx) {
    const book = new ExcelJS.Workbook();
    try {
      await book.xlsx.load(file.buffer);
    } catch {
      throw new AppError(
        400,
        'FILE_INVALID',
        'The file could not be read. Use the downloaded template (.xlsx) or a CSV file.',
      );
    }
    const sheet = book.worksheets[0];
    if (!sheet) throw new AppError(400, 'FILE_INVALID', 'The file has no sheet.');
    table = [];
    sheet.eachRow({ includeEmpty: false }, (row, rowNo) => {
      table.push({ rowNo, cells: Array.from({ length: width }, (_, i) => cellText(row.getCell(i + 1).value)) });
    });
  } else {
    const content = file.buffer.toString('utf8').replace(/^\uFEFF/, '');
    if (content.includes('\u0000') || content.includes('\uFFFD')) {
      throw new AppError(400, 'FILE_INVALID', 'The file is not an Excel file or a UTF-8 CSV file.');
    }
    table = parseCsv(content).map((cells, i) => ({
      rowNo: i + 1,
      cells: Array.from({ length: width }, (_, c) => String(cells[c] ?? '').trim()),
    }));
  }
  const rows = table.filter((r) => r.rowNo !== 1 && r.cells.some((c) => c !== ''));
  if (rows.length === 0) throw new AppError(400, 'FILE_EMPTY', 'The file has no rows under the headings.');
  if (rows.length > MAX_ROWS) {
    throw new AppError(400, 'FILE_TOO_LONG', `The file has ${rows.length} rows; at most ${MAX_ROWS} per file.`);
  }
  return rows;
}

const codeSchema = z
  .string()
  .max(20, 'Codes have at most 20 characters.')
  .regex(/^[A-Za-z0-9._-]+$/, 'Codes use letters, digits, dot, dash or underscore only.')
  .transform((v) => v.toUpperCase());
const employeeRow = z.object({
  employeeCode: z
    .string()
    .max(30, 'Employee codes have at most 30 characters.')
    .regex(/^[A-Za-z0-9._-]*$/, 'Employee codes use letters, digits, dot, dash or underscore only.')
    .transform((v) => v || undefined),
  firstName: z.string().min(1, 'Enter the first name.').max(100, 'First name: at most 100 characters.'),
  lastName: z.string().min(1, 'Enter the last name.').max(100, 'Last name: at most 100 characters.'),
  email: z.string().max(254).pipe(z.email('Enter a valid work email address.')),
  phone: z
    .string()
    .max(30, 'Phone: at most 30 characters.')
    .regex(/^[0-9+()\-.\s]*$/, 'Phone: use only digits, spaces and + ( ) - .')
    .transform((v) => v || null),
  jobTitle: z
    .string()
    .max(150, 'Job title: at most 150 characters.')
    .transform((v) => v || null),
  roleCode: z
    .string()
    .transform((v) => v.toUpperCase() || 'EMPLOYEE')
    .pipe(
      z.enum(['EMPLOYEE', 'MANAGER', 'ADMIN', 'HR_ADMIN', 'PAYROLL_ADMIN'], {
        message: 'Role must be EMPLOYEE, MANAGER, ADMIN, HR_ADMIN or PAYROLL_ADMIN.',
      }),
    ),
  managerCode: z.string(),
  joiningDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Joining date: use the format YYYY-MM-DD.')
    .refine(isValidDate, 'Joining date: enter a real date.'),
});

function parse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) throw fail(String(result.error.issues[0].path[0] ?? ''), result.error.issues[0].message);
  return result.data;
}

async function departmentId(entityId, deptCode, label, transaction) {
  if (!deptCode) return null;
  const dept = await Department.findOne({ where: { entityId, code: deptCode.toUpperCase() }, transaction });
  if (!dept) throw fail(label, `No department with code ${deptCode} in this entity.`);
  return dept.id;
}

async function employeeIdByCode(employeeCode, transaction) {
  if (!employeeCode) return null;
  const e = await Employee.findOne({ where: { employeeCode }, transaction });
  if (!e) throw fail('managerCode', `No employee with code ${employeeCode}.`);
  return e.id;
}

/** Creates one row of the file inside the import transaction. Returns a short label of what was created. */
async function importRow(auth, type, entity, v, req, transaction) {
  if (type === 'employees') {
    const row = parse(employeeRow, v);
    const created = await insertEmployee(
      auth,
      {
        employeeCode: row.employeeCode,
        firstName: row.firstName,
        lastName: row.lastName,
        email: row.email,
        phone: row.phone,
        jobTitle: row.jobTitle,
        hiredOn: row.joiningDate,
        roleCode: row.roleCode,
        managerEmployeeId: await employeeIdByCode(row.managerCode, transaction),
      },
      req,
      transaction,
    );
    await EmployeeEntityAssignment.create(
      {
        employeeId: created.employee.id,
        entityId: entity.id,
        isPrimary: true,
        effectiveFrom: row.joiningDate,
        createdByUserId: auth.user.id,
      },
      { transaction },
    );
    return `${created.employee.employeeCode} · ${created.employee.displayName}`;
  }
  if (!v.name) throw fail('name', 'Enter the name.');
  if (v.name.length > 100) throw fail('name', 'Name: at most 100 characters.');
  const body = { entityId: Number(entity.id), code: parse(codeSchema, v.code), name: v.name };
  if (type === 'locations') body.address = v.address ? v.address.slice(0, 500) : null;
  if (type === 'grades') body.description = v.description ? v.description.slice(0, 500) : null;
  if (type === 'departments') {
    body.parentDepartmentId = await departmentId(entity.id, v.parentCode, 'parentCode', transaction);
    body.managerEmployeeId = await employeeIdByCode(v.managerCode, transaction);
  }
  if (type === 'designations')
    body.departmentId = await departmentId(entity.id, v.departmentCode, 'departmentCode', transaction);
  await createMaster(auth, type, body, req, { transaction });
  return `${body.code} · ${body.name}`;
}

/**
 * Checks (mode PREVIEW) or imports (mode IMPORT) a file. Answers with one result per row; nothing is saved unless
 * the mode is IMPORT and every row is valid.
 */
export async function runImport(auth, { type, entityId, mode }, file, req) {
  const t = typeOf(type);
  checkPermission(auth, type);
  const entity = await requireEntityAccess(auth, entityId);
  const rows = await readRows(file, t.columns.length);

  const results = [];
  const transaction = await sequelize.transaction();
  let committed = false;
  try {
    for (const { rowNo, cells } of rows) {
      const values = Object.fromEntries(t.columns.map((c, i) => [c.key, cells[i]]));
      const missing = t.columns.find((c) => c.required && !values[c.key]);
      if (missing) {
        results.push({ rowNo, result: 'ERROR', label: null, message: `${missing.header} is required.` });
        continue;
      }
      try {
        const label = await importRow(auth, type, entity, values, req, transaction);
        results.push({ rowNo, result: 'OK', label, message: null });
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        results.push({ rowNo, result: 'ERROR', label: null, message: error.details?.[0]?.message ?? error.message });
      }
    }
    const errors = results.filter((r) => r.result === 'ERROR').length;
    if (mode === 'IMPORT' && errors === 0) {
      await recordAudit(
        {
          ...auditContext(req),
          action: 'ORG_IMPORT_APPLIED',
          resourceType: 'entity',
          resourceId: entity.id,
          newValue: { type, file: file.originalname.slice(0, 200), rows: results.length },
        },
        transaction,
      );
      await transaction.commit();
      committed = true;
    } else {
      await transaction.rollback();
    }
  } catch (error) {
    if (!committed) await transaction.rollback().catch(() => {});
    throw error;
  }
  const errors = results.filter((r) => r.result === 'ERROR').length;
  return {
    type,
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    mode,
    imported: committed,
    total: results.length,
    valid: results.length - errors,
    errors,
    rows: results,
  };
}

/** The template: the headings to fill, and a sheet explaining how. */
export async function buildImportTemplate(auth, { type }) {
  const t = typeOf(type);
  checkPermission(auth, type);
  const book = new ExcelJS.Workbook();
  book.creator = 'OlivePulse';
  const sheet = book.addWorksheet(t.label);
  sheet.columns = t.columns.map((c) => ({
    header: c.required ? `${c.header} *` : c.header,
    width: Math.max(16, c.header.length + 4),
  }));
  sheet.getRow(1).font = { bold: true };
  for (let i = 1; i <= t.columns.length; i += 1) sheet.getColumn(i).numFmt = '@';
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  const help = book.addWorksheet('How to fill');
  help.getColumn(1).width = 110;
  [...HELP.common, ...(HELP[type] ?? []), ...(type === 'designations' ? HELP.departments : [])].forEach((line) =>
    help.addRow([line]),
  );
  return { buffer: Buffer.from(await book.xlsx.writeBuffer()), name: `import-${type}.xlsx` };
}
