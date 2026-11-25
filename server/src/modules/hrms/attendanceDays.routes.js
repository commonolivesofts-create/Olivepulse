import { Router } from 'express';
import { z } from 'zod';
import { requireAnyPermission, requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { isValidDate } from '../../utils/workTime.js';
import * as days from './attendanceDays.service.js';

const id = z.coerce.number().int().positive();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(isValidDate, 'Enter a real date.');
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use the format YYYY-MM.');
const reason = z
  .string({ message: 'Give the reason for the change.' })
  .trim()
  .min(3, 'Give the reason for the change.')
  .max(500, 'Use at most 500 characters.');

const registerSchema = { query: z.object({ entityId: id, date }) };
const daySchema = { query: z.object({ entityId: id, employeeId: id, date }) };
const monthSchema = { query: z.object({ entityId: id, month, employeeId: id.optional() }) };
const teamMonthSchema = { query: z.object({ entityId: id, month }) };
const punchesSchema = {
  body: z
    .object({
      entityId: id,
      employeeId: id,
      date,
      punches: z
        .array(
          z
            .object({
              time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM.'),
              nextDay: z.boolean().default(false),
              type: z.enum(['IN', 'OUT'], { message: 'Choose IN or OUT.' }),
            })
            .strict(),
        )
        .max(20, 'At most 20 punches in a day.'),
      reason,
    })
    .strict(),
};
const recalcSchema = {
  body: z
    .object({ entityId: id, from: date, to: date, employeeId: id.optional() })
    .strict()
    .refine((b) => b.to >= b.from, { message: 'The end date cannot be before the start date.', path: ['to'] }),
};

/** Stage 7D routes: attendance register, days, corrections, recalculation, month views. */
export function createAttendanceDaysRouter() {
  const router = Router();
  const v = (req) => req.validated;

  router.get(
    '/attendance/register',
    requirePermission('attendance.view_team'),
    validate(registerSchema),
    async (req, res) => {
      sendSuccess(res, { data: await days.getRegister(req.auth, v(req).query) });
    },
  );
  router.get(
    '/attendance/day',
    requireAnyPermission('attendance.view_own', 'attendance.view_team'),
    validate(daySchema),
    async (req, res) => {
      sendSuccess(res, { data: await days.getDay(req.auth, v(req).query) });
    },
  );
  router.get(
    '/attendance/month',
    requireAnyPermission('attendance.view_own', 'attendance.view_team'),
    validate(monthSchema),
    async (req, res) => {
      sendSuccess(res, { data: await days.getMonth(req.auth, v(req).query) });
    },
  );
  router.get(
    '/attendance/team-month',
    requirePermission('attendance.view_team'),
    validate(teamMonthSchema),
    async (req, res) => {
      sendSuccess(res, { data: await days.getTeamMonth(req.auth, v(req).query) });
    },
  );
  router.put(
    '/attendance/day/punches',
    requirePermission('attendance.view_team', 'attendance.manage'),
    validate(punchesSchema),
    async (req, res) => {
      const data = await days.setDayPunches(req.auth, v(req).body, req);
      sendSuccess(res, { data, message: 'Attendance saved and recalculated.' });
    },
  );
  router.post(
    '/attendance/recalculate',
    requirePermission('attendance.view_team', 'attendance.recalculate'),
    validate(recalcSchema),
    async (req, res) => {
      const data = await days.recalculatePeriod(req.auth, v(req).body, req);
      sendSuccess(res, {
        data,
        message: `${data.calculated} day(s) calculated, ${data.changed} changed${data.skipped ? `, ${data.skipped} skipped (approved or locked month)` : ''}${data.failed ? `, ${data.failed} failed` : ''}.`,
      });
    },
  );

  return router;
}
