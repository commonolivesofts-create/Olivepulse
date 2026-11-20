import { DataTypes, Model } from 'sequelize';
import { jsonColumn } from './jsonColumn.js';

export const REPORT_STATUSES = ['DRAFT', 'SUBMITTED'];
/** Who submitted a report / added an entry: the employee, or the worker's auto-fill and auto-submit (D-142). */
export const SOURCES = ['MANUAL', 'AUTO'];
/** Entry types (decision D-48). TASK needs a task; PROJECT needs a project; the rest need neither. */
export const WORK_TYPES = ['TASK', 'PROJECT', 'MEETING', 'SUPPORT', 'ADMIN', 'LEARNING', 'OTHER'];
/** Reasons for excused days (decision D-51). */
export const EXCUSE_REASONS = ['LEAVE', 'SICK', 'BUSINESS_TRIP', 'TRAINING', 'OTHER'];
export const MAX_DAY_MINUTES = 1440;
export const MAX_ENTRIES = 50;
/** Saved results of finished days (Stage 4E, D-70). DUE and FUTURE never happen: only finished days are saved. */
export const FROZEN_STATES = [
  'SUBMITTED',
  'SUBMITTED_LATE',
  'MISSING',
  'EXCUSED',
  'NON_WORKING',
  'NOT_REQUIRED',
  'BEFORE_START',
];
/** Why a saved day looks the way it does (D-70, D-71, D-73). */
export const FROZEN_SOURCES = ['AUTO', 'BACKFILL', 'LATE_REPORT', 'EXCUSE', 'RECALCULATED'];

export class WorkCalendar extends Model {}
export class WorkCalendarDay extends Model {}
export class CalendarHoliday extends Model {}
export class DailyReport extends Model {}
export class DailyReportEntry extends Model {}
export class DailyReportRevision extends Model {}
export class DailyReportException extends Model {}
export class DailyComplianceDay extends Model {}

/** @param {import('sequelize').Sequelize} sequelize */
export function initDailyReportModels(sequelize) {
  const id = { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true };
  const fk = (allowNull = false) => ({ type: DataTypes.BIGINT.UNSIGNED, allowNull });

  WorkCalendar.init(
    {
      id,
      name: { type: DataTypes.STRING(100), allowNull: false },
      timezone: { type: DataTypes.STRING(64), allowNull: false },
      activeFrom: { type: DataTypes.DATEONLY, allowNull: false },
      activeTo: { type: DataTypes.DATEONLY, allowNull: true },
      isDefault: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    },
    { sequelize, tableName: 'work_calendars', modelName: 'WorkCalendar' },
  );

  WorkCalendarDay.init(
    {
      calendarId: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true },
      weekdayIso: { type: DataTypes.TINYINT.UNSIGNED, primaryKey: true },
      isWorking: { type: DataTypes.BOOLEAN, allowNull: false },
    },
    { sequelize, tableName: 'work_calendar_days', modelName: 'WorkCalendarDay', timestamps: false },
  );

  CalendarHoliday.init(
    {
      id,
      calendarId: fk(),
      holidayDate: { type: DataTypes.DATEONLY, allowNull: false },
      name: { type: DataTypes.STRING(100), allowNull: false },
      isWorkingOverride: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    },
    { sequelize, tableName: 'calendar_holidays', modelName: 'CalendarHoliday' },
  );

  DailyReport.init(
    {
      id,
      employeeId: fk(),
      workDate: { type: DataTypes.DATEONLY, allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'DRAFT' },
      summary: { type: DataTypes.TEXT, allowNull: true },
      blockers: { type: DataTypes.TEXT, allowNull: true },
      nextPlan: { type: DataTypes.TEXT, allowNull: true },
      noWorkReason: { type: DataTypes.TEXT, allowNull: true },
      submittedAt: { type: DataTypes.DATE(3), allowNull: true },
      firstSubmittedAt: { type: DataTypes.DATE(3), allowNull: true },
      isLate: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      cutoffAt: { type: DataTypes.DATE(3), allowNull: true },
      submitSource: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'MANUAL' },
      autoFilledAt: { type: DataTypes.DATE(3), allowNull: true },
    },
    { sequelize, tableName: 'daily_reports', modelName: 'DailyReport' },
  );

  DailyReportEntry.init(
    {
      id,
      dailyReportId: fk(),
      taskId: fk(true),
      projectId: fk(true),
      workType: { type: DataTypes.STRING(20), allowNull: false },
      description: { type: DataTypes.TEXT, allowNull: false },
      minutesSpent: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      progressNote: { type: DataTypes.TEXT, allowNull: true },
      sortOrder: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
      source: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'MANUAL' },
    },
    { sequelize, tableName: 'daily_report_entries', modelName: 'DailyReportEntry', timestamps: false },
  );

  DailyReportRevision.init(
    {
      id,
      dailyReportId: fk(),
      actorUserId: fk(),
      revisionNo: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      changedAt: { type: DataTypes.DATE(3), allowNull: false, defaultValue: DataTypes.NOW },
      changeReason: { type: DataTypes.STRING(500), allowNull: true },
      beforeJson: jsonColumn('beforeJson', { allowNull: false }),
      afterJson: jsonColumn('afterJson', { allowNull: false }),
    },
    { sequelize, tableName: 'daily_report_revisions', modelName: 'DailyReportRevision', timestamps: false },
  );

  DailyReportException.init(
    {
      id,
      employeeId: fk(),
      workDate: { type: DataTypes.DATEONLY, allowNull: false },
      reasonCode: { type: DataTypes.STRING(30), allowNull: false },
      note: { type: DataTypes.STRING(500), allowNull: true },
      approvedByUserId: fk(),
    },
    { sequelize, tableName: 'daily_report_exceptions', modelName: 'DailyReportException' },
  );

  DailyComplianceDay.init(
    {
      id,
      employeeId: fk(),
      workDate: { type: DataTypes.DATEONLY, allowNull: false },
      dayKind: { type: DataTypes.STRING(10), allowNull: false },
      wasRequired: { type: DataTypes.BOOLEAN, allowNull: false },
      wasActive: { type: DataTypes.BOOLEAN, allowNull: false },
      hadStarted: { type: DataTypes.BOOLEAN, allowNull: false },
      cutoffAt: { type: DataTypes.DATE(3), allowNull: false },
      state: { type: DataTypes.STRING(20), allowNull: false },
      expected: { type: DataTypes.BOOLEAN, allowNull: false },
      dailyReportId: fk(true),
      source: { type: DataTypes.STRING(16), allowNull: false },
      frozenAt: { type: DataTypes.DATE(3), allowNull: false },
    },
    { sequelize, tableName: 'daily_compliance_days', modelName: 'DailyComplianceDay' },
  );
}
