import {
  sequelize,
  CalendarHoliday,
  SystemSetting,
  WorkCalendar,
  WorkCalendarDay,
} from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../../services/audit.service.js';
import { isValidTimeZone } from '../../utils/workTime.js';
import { DEFAULT_REQUIRED_KEY } from '../employees/reportingPolicy.js';

/** Reporting policy keys in system_settings (D-46). */
const POLICY_KEYS = {
  defaultRequired: DEFAULT_REQUIRED_KEY,
  cutoffTime: 'daily_reporting.cutoff_time',
  graceMinutes: 'daily_reporting.grace_minutes',
  editWindowWorkingDays: 'daily_reporting.edit_window_working_days',
  requireMinutes: 'daily_reporting.require_minutes',
  autofillTime: 'daily_reporting.autofill_time',
  autoSubmitEnabled: 'daily_reporting.auto_submit_enabled',
  workdayMinutes: 'daily_reporting.workday_minutes',
};
const POLICY_DEFAULTS = {
  defaultRequired: true,
  cutoffTime: null,
  graceMinutes: 0,
  editWindowWorkingDays: 1,
  requireMinutes: false,
  autofillTime: '19:30',
  autoSubmitEnabled: true,
  workdayMinutes: 480,
};

const fieldError = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);
const audit = (req, entry, transaction) =>
  recordAudit({ actorUserId: req.auth.user.id, requestId: req.id, ...entry }, transaction);

// ---------- Reporting policy ----------

export async function getPolicy({ transaction } = {}) {
  const rows = await SystemSetting.findAll({ where: { settingKey: Object.values(POLICY_KEYS) }, transaction });
  const byKey = new Map(rows.map((row) => [row.settingKey, row.valueJson]));
  return Object.fromEntries(
    Object.entries(POLICY_KEYS).map(([name, key]) => [name, byKey.has(key) ? byKey.get(key) : POLICY_DEFAULTS[name]]),
  );
}

/** Saves the changed values and audits old → new, which is the policy's change history (DAY-001). */
export async function updatePolicy(auth, input, req) {
  const current = await getPolicy();
  // A chosen auto-fill time must come before the cutoff, or there is no time to review it (D-142). Changing only the
  // deadline is always allowed: when the auto-fill time is not earlier, the report is filled at the deadline.
  const cutoff = input.cutoffTime !== undefined ? input.cutoffTime : current.cutoffTime;
  const autofill = input.autofillTime;
  const autofillChanged = autofill !== undefined && autofill !== current.autofillTime;
  if (autofillChanged && cutoff && autofill >= cutoff) {
    throw fieldError('autofillTime', 'Choose an auto-fill time before the daily deadline.');
  }
  const changes = Object.fromEntries(
    Object.entries(input).filter(([name, value]) => value !== undefined && value !== current[name]),
  );
  if (Object.keys(changes).length === 0) return current;

  await sequelize.transaction(async (transaction) => {
    for (const [name, value] of Object.entries(changes)) {
      // Plain SQL: an empty cutoff is stored as the JSON value null, which the model would turn into SQL NULL.
      const json = JSON.stringify(value);
      await sequelize.query(
        `INSERT INTO system_settings (setting_key, value_json, changed_by_user_id) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE value_json = ?, changed_by_user_id = ?, updated_at = CURRENT_TIMESTAMP(3)`,
        { replacements: [POLICY_KEYS[name], json, auth.user.id, json, auth.user.id], transaction },
      );
    }
    await audit(
      req,
      {
        action: 'REPORTING_POLICY_CHANGED',
        resourceType: 'setting',
        resourceId: 'reporting_policy',
        oldValue: Object.fromEntries(Object.keys(changes).map((name) => [name, current[name]])),
        newValue: changes,
      },
      transaction,
    );
  });
  return getPolicy();
}

// ---------- Work calendar (D-1, D-44, D-45) ----------

/** The company calendar as plain data for the rules in workdays.js, or null before the Admin has set it up. */
export async function getCalendar({ transaction } = {}) {
  const calendar = await WorkCalendar.findOne({
    where: { isDefault: true },
    include: [
      { model: WorkCalendarDay, as: 'days' },
      { model: CalendarHoliday, as: 'holidays' },
    ],
    order: [[{ model: CalendarHoliday, as: 'holidays' }, 'holidayDate', 'ASC']],
    transaction,
  });
  if (!calendar) return null;
  return {
    id: Number(calendar.id),
    name: calendar.name,
    timezone: calendar.timezone,
    activeFrom: calendar.activeFrom,
    workingWeekdays: new Set(calendar.days.filter((d) => d.isWorking).map((d) => Number(d.weekdayIso))),
    holidays: new Map(
      calendar.holidays.map((h) => [
        h.holidayDate,
        { id: Number(h.id), name: h.name, isWorkingOverride: Boolean(h.isWorkingOverride) },
      ]),
    ),
  };
}

/** The calendar for the settings screen (lists instead of Set/Map). */
export function presentCalendar(calendar) {
  if (!calendar) return null;
  return {
    id: calendar.id,
    timezone: calendar.timezone,
    activeFrom: calendar.activeFrom,
    workingWeekdays: [...calendar.workingWeekdays].sort(),
    holidays: [...calendar.holidays.entries()].map(([date, h]) => ({ id: h.id, date, ...h })),
  };
}

const describe = (calendar) =>
  calendar
    ? {
        timezone: calendar.timezone,
        activeFrom: calendar.activeFrom,
        workingWeekdays: [...calendar.workingWeekdays].sort().join(','),
      }
    : null;

/** Creates the company calendar the first time; afterwards changes it (audited). */
export async function saveCalendar(auth, { timezone, workingWeekdays, activeFrom }, req) {
  if (!isValidTimeZone(timezone)) throw fieldError('timezone', 'Choose a time zone from the list.');
  const weekdays = [...new Set(workingWeekdays)].sort();
  if (weekdays.length === 0) throw fieldError('workingWeekdays', 'Choose at least one working day.');

  const before = await getCalendar();
  await sequelize.transaction(async (transaction) => {
    let calendarId = before?.id;
    if (calendarId) {
      await WorkCalendar.update({ timezone, activeFrom }, { where: { id: calendarId }, transaction });
      await WorkCalendarDay.destroy({ where: { calendarId }, transaction });
    } else {
      const created = await WorkCalendar.create(
        { name: 'Company calendar', timezone, activeFrom, isDefault: true },
        { transaction },
      );
      calendarId = created.id;
    }
    await WorkCalendarDay.bulkCreate(
      [1, 2, 3, 4, 5, 6, 7].map((weekdayIso) => ({ calendarId, weekdayIso, isWorking: weekdays.includes(weekdayIso) })),
      { transaction },
    );
    await audit(
      req,
      {
        action: before ? 'WORK_CALENDAR_CHANGED' : 'WORK_CALENDAR_CREATED',
        resourceType: 'setting',
        resourceId: 'work_calendar',
        oldValue: describe(before),
        newValue: { timezone, activeFrom, workingWeekdays: weekdays.join(',') },
      },
      transaction,
    );
  });
  return presentCalendar(await getCalendar());
}

async function requireCalendar() {
  const calendar = await getCalendar();
  if (!calendar) throw new AppError(409, 'CALENDAR_NOT_SET_UP', 'Set up the work calendar first.');
  return calendar;
}

export async function addHoliday(auth, { date, name, isWorkingOverride }, req) {
  const calendar = await requireCalendar();
  if (calendar.holidays.has(date)) throw fieldError('date', 'This date is already in the list.');
  await sequelize.transaction(async (transaction) => {
    await CalendarHoliday.create(
      { calendarId: calendar.id, holidayDate: date, name, isWorkingOverride },
      { transaction },
    );
    await audit(
      req,
      {
        action: 'HOLIDAY_ADDED',
        resourceType: 'setting',
        resourceId: 'work_calendar',
        newValue: { date, name, workingDay: isWorkingOverride },
      },
      transaction,
    );
  });
  return presentCalendar(await getCalendar());
}

export async function removeHoliday(auth, holidayId, req) {
  const calendar = await requireCalendar();
  const holiday = await CalendarHoliday.findOne({ where: { id: holidayId, calendarId: calendar.id } });
  if (!holiday) throw new AppError(404, 'NOT_FOUND', 'Holiday not found.');
  await sequelize.transaction(async (transaction) => {
    await holiday.destroy({ transaction });
    await audit(
      req,
      {
        action: 'HOLIDAY_REMOVED',
        resourceType: 'setting',
        resourceId: 'work_calendar',
        oldValue: { date: holiday.holidayDate, name: holiday.name },
      },
      transaction,
    );
  });
  return presentCalendar(await getCalendar());
}
