import { Router } from 'express';
import { z } from 'zod';
import { requireAnyPermission, requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { isValidDate, localDate } from '../../utils/workTime.js';
import { ASSIGNMENT_TYPES, HOLIDAY_TYPES, SHIFT_STATUSES } from '../../database/models/hrms.js';
import * as shifts from './shifts.service.js';
import * as assignments from './shiftAssignments.service.js';
import * as holidays from './holidays.service.js';
import * as schedule from './schedule.service.js';
import { requireEntityAccess } from './hrms.service.js';

const id = z.coerce.number().int().positive();
const idParams = { params: z.object({ id }) };
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(isValidDate, 'Enter a real date.');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use the format HH:MM (24 hours).');
const minutes = (max, label) => z.number().int().min(0, `${label} cannot be negative.`).max(max, `At most ${max}.`);
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use the format YYYY-MM.');

const weekday = z
  .object({
    weekdayIso: z.number().int().min(1).max(7),
    isWeekOff: z.boolean(),
    startTime: time.nullable().optional(),
    endTime: time.nullable().optional(),
    breakMinutes: minutes(720, 'The break').nullable().optional(),
  })
  .strict()
  .refine((d) => Boolean(d.startTime) === Boolean(d.endTime), {
    message: 'Give both start and end time, or neither (to use the shift default).',
    path: ['endTime'],
  });

const shiftFields = {
  code: z
    .string()
    .trim()
    .min(1, 'Enter a code.')
    .max(20, 'Use at most 20 characters.')
    .regex(/^[A-Za-z0-9._-]+$/, 'Use letters, digits, dot, dash or underscore only.')
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(1, 'Enter a name.').max(100, 'Use at most 100 characters.'),
  startTime: time,
  endTime: time,
  breakMinutes: minutes(720, 'The break'),
  expectedMinutes: minutes(1440, 'Expected minutes').optional(),
  minMinutes: minutes(1440, 'Minimum minutes'),
  isOvernight: z.boolean(),
  status: z.enum(SHIFT_STATUSES),
  weekdays: z.array(weekday).max(7),
};

const listShiftsSchema = { query: z.object({ entityId: id, status: z.enum(SHIFT_STATUSES).optional() }) };
const createShiftSchema = {
  body: z
    .object({ entityId: id, ...shiftFields })
    .partial({ status: true, weekdays: true, breakMinutes: true, isOvernight: true })
    .strict(),
};
const updateShiftSchema = { params: z.object({ id }), body: z.object(shiftFields).partial().strict() };

const reason = z
  .string()
  .trim()
  .max(500, 'Use at most 500 characters.')
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional();
const assignmentFields = {
  entityId: id,
  shiftId: id,
  assignmentType: z.enum(ASSIGNMENT_TYPES).default('REGULAR'),
  effectiveFrom: date,
  effectiveTo: date.nullable().optional().default(null),
  reason,
};
const listAssignmentsSchema = {
  query: z.object({ entityId: id, employeeId: id.optional(), current: z.stringbool().optional() }),
};
const assignSchema = { body: z.object({ ...assignmentFields, employeeId: id }).strict() };
const bulkSchema = {
  body: z
    .object({
      ...assignmentFields,
      employeeIds: z.array(id).min(1, 'Choose at least one employee.').max(200, 'Choose at most 200 people at once.'),
      preview: z.boolean().default(true),
    })
    .strict(),
};
const endSchema = { params: z.object({ id }), body: z.object({ effectiveTo: date }).strict() };

const holidayFields = {
  date,
  name: z.string().trim().min(1, 'Enter a name.').max(150, 'Use at most 150 characters.'),
  holidayType: z.enum(HOLIDAY_TYPES).default('PUBLIC'),
  isPaid: z.boolean().default(true),
  overridesWeekOff: z.boolean().default(false),
  status: z.enum(['ACTIVE', 'INACTIVE']),
};
const listHolidaysSchema = { query: z.object({ entityId: id, year: z.coerce.number().int().min(2000).max(2100) }) };
const createHolidaySchema = {
  body: z
    .object({ entityId: id, ...holidayFields })
    .omit({ status: true })
    .strict(),
};
const updateHolidaySchema = {
  params: z.object({ id }),
  body: z
    .object({
      date,
      name: holidayFields.name,
      holidayType: z.enum(HOLIDAY_TYPES),
      isPaid: z.boolean(),
      overridesWeekOff: z.boolean(),
      status: holidayFields.status,
    })
    .partial()
    .strict(),
};

const scheduleSchema = { query: z.object({ entityId: id, month, employeeId: id.optional() }) };
const teamSchema = { query: z.object({ entityId: id, month }) };
const entityQuery = { query: z.object({ entityId: id }) };

/** Stage 7B routes: shifts, shift assignments, holidays, work schedule. */
export function createScheduleRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const manageShifts = requirePermission('shifts.view', 'shifts.manage');
  const manageAssignments = requirePermission('shift_assignments.view', 'shift_assignments.manage');

  // Shifts (rows 39, 40, 45)
  router.get('/shifts', requirePermission('shifts.view'), validate(listShiftsSchema), async (req, res) => {
    sendSuccess(res, { data: await shifts.listShifts(req.auth, v(req).query) });
  });
  router.get('/shifts/:id', requirePermission('shifts.view'), validate(idParams), async (req, res) => {
    sendSuccess(res, { data: await shifts.getShift(req.auth, v(req).params.id) });
  });
  router.post('/shifts', manageShifts, validate(createShiftSchema), async (req, res) => {
    const body = { breakMinutes: 0, isOvernight: false, ...v(req).body };
    const data = await shifts.createShift(req.auth, body, req);
    sendSuccess(res, { status: 201, data, message: 'Shift created.' });
  });
  router.patch('/shifts/:id', manageShifts, validate(updateShiftSchema), async (req, res) => {
    const data = await shifts.updateShift(req.auth, v(req).params.id, v(req).body, req);
    sendSuccess(res, { data, message: 'Shift saved.' });
  });
  router.post('/shifts/:id/make-default', manageShifts, validate(idParams), async (req, res) => {
    const data = await shifts.setDefaultShift(req.auth, v(req).params.id, req);
    sendSuccess(res, { data, message: 'Default shift changed.' });
  });

  // Shift assignments (rows 41–43)
  router.get(
    '/shift-assignments',
    requirePermission('shift_assignments.view'),
    validate(listAssignmentsSchema),
    async (req, res) => {
      sendSuccess(res, { data: await assignments.listAssignments(req.auth, v(req).query) });
    },
  );
  router.post('/shift-assignments', manageAssignments, validate(assignSchema), async (req, res) => {
    const data = await assignments.assignShift(req.auth, v(req).body, req);
    sendSuccess(res, { status: 201, data, message: 'Shift assigned.' });
  });
  router.post('/shift-assignments/bulk', manageAssignments, validate(bulkSchema), async (req, res) => {
    const data = await assignments.bulkAssign(req.auth, v(req).body, req);
    const message = data.preview
      ? undefined
      : `${data.totals.saved} saved, ${data.totals.conflict + data.totals.failed} not saved.`;
    sendSuccess(res, { data, message });
  });
  router.post('/shift-assignments/:id/end', manageAssignments, validate(endSchema), async (req, res) => {
    const data = await assignments.endAssignment(req.auth, v(req).params.id, v(req).body, req);
    sendSuccess(res, { data, message: 'Shift assignment ended.' });
  });
  router.post('/shift-assignments/:id/cancel', manageAssignments, validate(idParams), async (req, res) => {
    const data = await assignments.cancelAssignment(req.auth, v(req).params.id, req);
    sendSuccess(res, { data, message: 'Shift assignment cancelled.' });
  });

  // Holidays (row 46)
  router.get('/holidays', requirePermission('holidays.manage'), validate(listHolidaysSchema), async (req, res) => {
    sendSuccess(res, { data: await holidays.listHolidays(req.auth, v(req).query) });
  });
  router.post('/holidays', requirePermission('holidays.manage'), validate(createHolidaySchema), async (req, res) => {
    const data = await holidays.createHoliday(req.auth, v(req).body, req);
    sendSuccess(res, { status: 201, data, message: 'Holiday added.' });
  });
  router.patch(
    '/holidays/:id',
    requirePermission('holidays.manage'),
    validate(updateHolidaySchema),
    async (req, res) => {
      const data = await holidays.updateHoliday(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Holiday saved.' });
    },
  );
  router.delete('/holidays/:id', requirePermission('holidays.manage'), validate(idParams), async (req, res) => {
    await holidays.removeHoliday(req.auth, v(req).params.id, req);
    sendSuccess(res, { message: 'Holiday removed.' });
  });

  // Work schedule (rows 48, 133)
  router.get(
    '/hrms/schedule',
    requireAnyPermission('work_schedule.view_own', 'work_schedule.view_team'),
    validate(scheduleSchema),
    async (req, res) => {
      sendSuccess(res, { data: await schedule.getEmployeeMonth(req.auth, v(req).query) });
    },
  );
  router.get(
    '/hrms/schedule/team',
    requirePermission('work_schedule.view_team'),
    validate(teamSchema),
    async (req, res) => {
      sendSuccess(res, { data: await schedule.getTeamMonth(req.auth, v(req).query) });
    },
  );

  // People of an entity in scope, for the employee pickers.
  router.get(
    '/hrms/entity-employees',
    requireAnyPermission('shift_assignments.manage', 'work_schedule.view_team'),
    validate(entityQuery),
    async (req, res) => {
      const entity = await requireEntityAccess(req.auth, v(req).query.entityId);
      const today = localDate(new Date(), entity.timezone);
      const people = await schedule.entityEmployees(req.auth, entity, today, '9999-12-31');
      sendSuccess(res, {
        data: people.map(({ employee }) => ({
          id: Number(employee.id),
          displayName: employee.displayName,
          employeeCode: employee.employeeCode,
        })),
      });
    },
  );

  return router;
}
