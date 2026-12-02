import { z } from 'zod';

const id = z.coerce.number().int().positive();
const name = (label) => z.string().trim().min(1, `Enter the ${label}.`).max(100, 'Use at most 100 characters.');
const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional();
const phone = z
  .string()
  .trim()
  .max(30, 'Use at most 30 characters.')
  .regex(/^[0-9+()\-.\s]*$/, 'Use only digits, spaces and + ( ) - .')
  .transform((value) => (value === '' ? null : value))
  .nullable()
  .optional();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), 'Enter a real date.')
  .nullable()
  .optional()
  .or(z.literal('').transform(() => null));
const employeeCode = z
  .string()
  .trim()
  .min(1, 'Enter an employee code.')
  .max(30, 'Use at most 30 characters.')
  .regex(/^[A-Za-z0-9._-]+$/, 'Use letters, digits, dot, dash or underscore only.');
const email = z.string().trim().max(254).pipe(z.email('Enter a valid email address.'));
const override = z.enum(['INHERIT', 'REQUIRED', 'EXEMPT'], { message: 'Choose Inherit, Required or Exempt.' });

export const idParams = { params: z.object({ id }) };

/**
 * Which people a list shows (product owner, 2026-12-02): `workspace=tasks` only Task Operations people (never
 * school-only people); `entityId` only the people of that entity (the Attendance & HR entity switch).
 */
const workspaceFilter = {
  workspace: z.enum(['tasks']).optional(),
  entityId: id.optional(),
};

export const workspaceSchema = { query: z.object(workspaceFilter) };

export const listSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    q: z.string().trim().max(100).optional(),
    status: z.enum(['ACTIVE', 'INACTIVE', 'ALL']).default('ACTIVE'),
    role: z.enum(['ADMIN', 'MANAGER', 'EMPLOYEE', 'HR_ADMIN', 'PAYROLL_ADMIN']).optional(),
    managerId: id.optional(),
    account: z.enum(['INVITED', 'ACTIVE', 'DISABLED']).optional(),
    noManager: z.stringbool().optional(),
    sort: z.enum(['name', 'code', 'hiredOn', 'createdAt']).default('name'),
    order: z.enum(['asc', 'desc']).default('asc'),
    ...workspaceFilter,
  }),
};

export const optionsSchema = {
  query: z.object({
    q: z.string().trim().max(100).optional(),
    managersOnly: z.stringbool().optional(),
    ...workspaceFilter,
  }),
};

export const createSchema = {
  body: z
    .object({
      employeeCode: employeeCode.optional(),
      firstName: name('first name'),
      lastName: name('last name'),
      displayName: optionalText(150),
      email,
      phone,
      jobTitle: optionalText(150),
      hiredOn: date,
      managerEmployeeId: id.nullable().optional(),
      roleCode: z.enum(['ADMIN', 'MANAGER', 'EMPLOYEE', 'HR_ADMIN', 'PAYROLL_ADMIN']).default('EMPLOYEE'),
      dailyRequirementOverride: override.default('INHERIT'),
    })
    .strict(),
};

export const updateSchema = {
  params: z.object({ id }),
  body: z
    .object({
      employeeCode,
      firstName: name('first name'),
      lastName: name('last name'),
      displayName: z.string().trim().min(1, 'Enter a display name.').max(150),
      email,
      phone,
      jobTitle: optionalText(150),
      hiredOn: date,
    })
    .partial()
    .strict(),
};

export const managerSchema = {
  params: z.object({ id }),
  body: z.object({ managerEmployeeId: id.nullable() }).strict(),
};

export const statusSchema = {
  params: z.object({ id }),
  body: z
    .object({
      status: z.enum(['ACTIVE', 'INACTIVE']),
      moveReportsToEmployeeId: id.nullable().optional(),
      reason: z.string().trim().max(500).optional(),
    })
    .strict(),
};

export const reportsPolicySchema = {
  params: z.object({ id }),
  body: z.object({ dailyRequirementOverride: override }).strict(),
};
