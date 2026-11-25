import { Router } from 'express';
import { z } from 'zod';
import { requireAnyPermission, requirePermission } from '../../middleware/authenticate.js';
import { requireRecentAuth } from '../../middleware/requireRecentAuth.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { EXCUSE_REASONS, MAX_DAY_MINUTES, MAX_ENTRIES, WORK_TYPES } from '../../database/models/dailyReports.js';
import { isValidDate } from '../../utils/workTime.js';
import * as reports from './dailyReports.service.js';
import * as exceptions from './exceptions.service.js';
import * as freeze from './freeze.service.js';
import * as policy from './policy.service.js';
import * as team from './team.service.js';

const id = z.coerce.number().int().positive();
const date = z.string().refine(isValidDate, 'Use a real date in the format YYYY-MM-DD.');
const longText = (max) =>
  z
    .string()
    .max(max, `Use at most ${max} characters.`)
    .transform((value) => (value.trim() === '' ? null : value))
    .nullable()
    .optional();

const entry = z
  .object({
    workType: z.enum(WORK_TYPES, { message: 'Choose what kind of work this was.' }),
    taskId: id.nullable().optional(),
    projectId: id.nullable().optional(),
    description: z.string().max(5000, 'Use at most 5000 characters.').default(''),
    minutesSpent: z.coerce
      .number({ message: 'Enter minutes as a number.' })
      .int('Use whole minutes.')
      .min(0, 'Use 0 or more minutes.')
      .max(MAX_DAY_MINUTES, `Use at most ${MAX_DAY_MINUTES} minutes.`)
      .nullable()
      .optional(),
    progressNote: longText(2000),
  })
  .strict();

const reportBody = z
  .object({
    summary: longText(5000),
    blockers: longText(5000),
    nextPlan: longText(5000),
    noWork: z.boolean().default(false),
    noWorkReason: longText(2000),
    entries: z.array(entry).max(MAX_ENTRIES, `Use at most ${MAX_ENTRIES} entries.`).default([]),
    // The version you loaded (null for a new report): protects against saving over another tab (D-50).
    updatedAt: z.iso.datetime({ offset: true }).nullable().optional(),
    changeReason: longText(500),
  })
  .strict();

// Reading also accepts "today": only the server knows the date in the company time zone.
const daySchema = { params: z.object({ date: z.literal('today').or(date) }) };
const saveSchema = { params: z.object({ date }), body: reportBody };
const daysSchema = { query: z.object({ from: date.optional(), to: date.optional() }) };
const idParams = { params: z.object({ id }) };
const search = z.string().trim().max(100).optional();
const teamDaySchema = {
  query: z.object({
    date: date.optional(),
    state: z
      .enum(['SUBMITTED', 'SUBMITTED_LATE', 'DUE', 'MISSING', 'EXCUSED', 'NON_WORKING', 'NOT_REQUIRED', 'BEFORE_START'])
      .optional(),
    q: search,
  }),
};
const teamPeriodSchema = { query: z.object({ from: date.optional(), to: date.optional(), q: search }) };
const personDaysSchema = {
  params: z.object({ employeeId: id }),
  query: z.object({ from: date.optional(), to: date.optional() }),
};
// A correction needs a reason (D-55).
const correctSchema = {
  params: z.object({ id }),
  body: reportBody.extend({
    changeReason: z.string().trim().min(1, 'Say why the report is corrected.').max(500, 'Use at most 500 characters.'),
  }),
};
const exceptionListSchema = {
  query: z.object({
    employeeId: id.optional(),
    from: date.optional(),
    to: date.optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  }),
};
const exceptionCreateSchema = {
  body: z
    .object({
      employeeId: id,
      from: date,
      to: date,
      reasonCode: z.enum(EXCUSE_REASONS, { message: 'Choose a reason.' }),
      note: longText(500),
    })
    .strict(),
};
const policySchema = {
  body: z
    .object({
      defaultRequired: z.boolean(),
      cutoffTime: z
        .string()
        .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time such as 18:00.')
        .nullable()
        .or(z.literal('').transform(() => null)),
      graceMinutes: z.coerce.number().int().min(0, 'Use 0 or more minutes.').max(720, 'Use at most 720 minutes.'),
      editWindowWorkingDays: z.coerce.number().int().min(0, 'Use 0 or more days.').max(10, 'Use at most 10 days.'),
      requireMinutes: z.boolean(),
      autofillTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time such as 19:30.'),
      autoSubmitEnabled: z.boolean(),
      workdayMinutes: z.coerce.number().int().min(60, 'Use at least 60 minutes.').max(960, 'Use at most 960 minutes.'),
    })
    .partial()
    .strict(),
};
const calendarSchema = {
  body: z
    .object({
      timezone: z.string().min(1, 'Choose a time zone.').max(64),
      workingWeekdays: z.array(z.number().int().min(1).max(7)).max(7),
      activeFrom: date,
    })
    .strict(),
};
// Recalculating saved days (D-73): a range of finished days and, to apply it, a reason.
const recalcRange = z.object({ from: date, to: date });
const recalcPreviewSchema = { query: recalcRange };
const recalcSchema = {
  body: recalcRange
    .extend({
      reason: z.string().trim().min(1, 'Say why these days are recalculated.').max(500, 'Use at most 500 characters.'),
    })
    .strict(),
};
const holidaySchema = {
  body: z
    .object({
      date,
      name: z.string().trim().min(1, 'Enter a name, e.g. Independence Day.').max(100, 'Use at most 100 characters.'),
      isWorkingOverride: z.boolean().default(false),
    })
    .strict(),
};

/** /daily-reports, /admin/settings/reporting-policy and /admin/work-calendar (Stage 4A). Scope rules in the services. */
export function createDailyReportsRouter() {
  const router = Router();
  const v = (req) => req.validated;

  // ---------- My reports ----------
  router.get(
    '/daily-reports/days',
    requirePermission('daily_reports.submit_own'),
    validate(daysSchema),
    async (req, res) => {
      sendSuccess(res, { data: await reports.getMyDays(req.auth, v(req).query) });
    },
  );

  router.get(
    '/daily-reports/days/:date',
    requirePermission('daily_reports.submit_own'),
    validate(daySchema),
    async (req, res) => {
      sendSuccess(res, { data: await reports.getMyDay(req.auth, v(req).params.date) });
    },
  );

  router.put(
    '/daily-reports/days/:date',
    requirePermission('daily_reports.submit_own'),
    validate(saveSchema),
    async (req, res) => {
      const data = await reports.saveMyDay(req.auth, v(req).params.date, v(req).body, { submit: false }, req);
      sendSuccess(res, { data, message: data.report?.status === 'SUBMITTED' ? 'Changes saved.' : 'Draft saved.' });
    },
  );

  router.post(
    '/daily-reports/days/:date/submit',
    requirePermission('daily_reports.submit_own'),
    validate(saveSchema),
    async (req, res) => {
      const data = await reports.saveMyDay(req.auth, v(req).params.date, v(req).body, { submit: true }, req);
      // Submitting an already submitted report only saves the changes (D-50).
      const first = new Date(data.report.submittedAt).getTime() === new Date(data.report.firstSubmittedAt).getTime();
      const message = !first ? 'Changes saved.' : data.report.isLate ? 'Report submitted (late).' : 'Report submitted.';
      sendSuccess(res, { data, message });
    },
  );

  router.get('/daily-reports/task-options', requirePermission('daily_reports.submit_own'), async (req, res) => {
    sendSuccess(res, { data: await reports.getTaskOptions(req.auth) });
  });

  // ---------- Excused days (D-51) ----------
  router.get(
    '/daily-reports/exceptions',
    requirePermission('daily_reports.manage_exceptions'),
    validate(exceptionListSchema),
    async (req, res) => {
      const { items, meta } = await exceptions.listExceptions(req.auth, v(req).query);
      sendSuccess(res, { data: items, meta });
    },
  );

  router.post(
    '/daily-reports/exceptions',
    requirePermission('daily_reports.manage_exceptions'),
    validate(exceptionCreateSchema),
    async (req, res) => {
      const data = await exceptions.addExceptions(req.auth, v(req).body, req);
      const message =
        data.created === 0
          ? 'These days were already excused.'
          : `${data.created} working ${data.created === 1 ? 'day' : 'days'} excused${data.skipped ? ` (${data.skipped} already were)` : ''}.`;
      sendSuccess(res, { status: 201, data, message });
    },
  );

  router.delete(
    '/daily-reports/exceptions/:id',
    requirePermission('daily_reports.manage_exceptions'),
    validate(idParams),
    async (req, res) => {
      await exceptions.removeException(req.auth, v(req).params.id, req);
      sendSuccess(res, { data: null, message: 'Excused day removed.' });
    },
  );

  // ---------- Team oversight (4B) ----------
  router.get(
    '/daily-reports/team/day',
    requirePermission('daily_reports.view_compliance'),
    validate(teamDaySchema),
    async (req, res) => {
      sendSuccess(res, { data: await team.getTeamDay(req.auth, v(req).query) });
    },
  );

  router.get(
    '/daily-reports/team/period',
    requirePermission('daily_reports.view_compliance'),
    validate(teamPeriodSchema),
    async (req, res) => {
      sendSuccess(res, { data: await team.getTeamPeriod(req.auth, v(req).query) });
    },
  );

  router.get('/daily-reports/team/summary', requirePermission('daily_reports.view_compliance'), async (req, res) => {
    sendSuccess(res, { data: await team.getTeamSummary(req.auth) });
  });

  router.get(
    '/daily-reports/people/:employeeId/days',
    requirePermission('daily_reports.view_compliance'),
    validate(personDaysSchema),
    async (req, res) => {
      const { params, query } = v(req);
      sendSuccess(res, { data: await team.getPersonDays(req.auth, params.employeeId, query) });
    },
  );

  // Your own reports need submit_own; others' reports need daily_reports.view (the service checks scope).
  router.get(
    '/daily-reports/:id',
    requireAnyPermission('daily_reports.submit_own', 'daily_reports.view'),
    validate(idParams),
    async (req, res) => {
      sendSuccess(res, { data: await reports.getReport(req.auth, v(req).params.id) });
    },
  );

  router.get(
    '/daily-reports/:id/task-options',
    requirePermission('daily_reports.correct'),
    validate(idParams),
    async (req, res) => {
      sendSuccess(res, { data: await reports.getAuthorTaskOptions(req.auth, v(req).params.id) });
    },
  );

  router.patch(
    '/daily-reports/:id/correct',
    requirePermission('daily_reports.correct'),
    validate(correctSchema),
    async (req, res) => {
      const data = await reports.correctReport(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Report corrected. The reason is shown on the report.' });
    },
  );

  // ---------- Reporting policy (D-46) ----------
  router.get('/admin/settings/reporting-policy', requirePermission('settings.view'), async (req, res) => {
    sendSuccess(res, { data: await policy.getPolicy() });
  });

  router.put(
    '/admin/settings/reporting-policy',
    requirePermission('settings.configure'),
    validate(policySchema),
    async (req, res) => {
      sendSuccess(res, {
        data: await policy.updatePolicy(req.auth, v(req).body, req),
        message: 'Reporting policy saved.',
      });
    },
  );

  // ---------- Work calendar (D-44, D-45) ----------
  router.get('/admin/work-calendar', requirePermission('settings.view'), async (req, res) => {
    sendSuccess(res, { data: policy.presentCalendar(await policy.getCalendar()) });
  });

  router.put(
    '/admin/work-calendar',
    requirePermission('work_calendar.configure'),
    validate(calendarSchema),
    async (req, res) => {
      sendSuccess(res, {
        data: await policy.saveCalendar(req.auth, v(req).body, req),
        message: 'Work calendar saved.',
      });
    },
  );

  router.post(
    '/admin/work-calendar/holidays',
    requirePermission('work_calendar.configure'),
    validate(holidaySchema),
    async (req, res) => {
      const data = await policy.addHoliday(req.auth, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Holiday added.' });
    },
  );

  router.delete(
    '/admin/work-calendar/holidays/:id',
    requirePermission('work_calendar.configure'),
    validate(idParams),
    async (req, res) => {
      sendSuccess(res, {
        data: await policy.removeHoliday(req.auth, v(req).params.id, req),
        message: 'Holiday removed.',
      });
    },
  );

  // ---------- Saved past days (4E, D-72, D-73) — Admin only ----------
  router.get('/admin/compliance-days', requirePermission('daily_reports.recalculate'), async (req, res) => {
    sendSuccess(res, { data: await freeze.getSavedDaysStatus() });
  });

  router.get(
    '/admin/compliance-days/recalculate/preview',
    requirePermission('daily_reports.recalculate'),
    validate(recalcPreviewSchema),
    async (req, res) => {
      sendSuccess(res, { data: await freeze.previewRecalculation(v(req).query) });
    },
  );

  router.post(
    '/admin/compliance-days/recalculate',
    requirePermission('daily_reports.recalculate'),
    requireRecentAuth,
    validate(recalcSchema),
    async (req, res) => {
      const data = await freeze.recalculate(req.auth, v(req).body, req);
      const days = `${data.changedDays} ${data.changedDays === 1 ? 'day' : 'days'}`;
      const people = `${data.people} ${data.people === 1 ? 'person' : 'people'}`;
      sendSuccess(res, { data, message: `Recalculated: ${days} changed for ${people}.` });
    },
  );

  return router;
}
