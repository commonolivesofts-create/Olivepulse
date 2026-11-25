import { DataTypes, Model } from 'sequelize';
import { jsonColumn } from './jsonColumn.js';

export const ENTITY_TYPES = ['SCHOOL', 'COMPANY', 'OTHER'];
export const ENTITY_STATUSES = ['ACTIVE', 'INACTIVE'];

export class Entity extends Model {}
export class EmployeeEntityAssignment extends Model {}
export class EmployeeModuleAccess extends Model {}
export class Shift extends Model {}
export class ShiftWeekday extends Model {}
export class EmployeeShiftAssignment extends Model {}
export class EntityHoliday extends Model {}

export class AttendanceStatus extends Model {}
export class AttendancePolicy extends Model {}
export class AttendanceDay extends Model {}
export class AttendancePunch extends Model {}
export class AttendanceDayRevision extends Model {}
export class AttendanceImportBatch extends Model {}
export class AttendanceImportRow extends Model {}
export class AttendanceMonthLock extends Model {}

export const POLICY_METHODS = ['FIRST_LAST', 'PAIRS'];
export const BREAK_METHODS = ['FIXED', 'ACTUAL'];
export const SHIFT_STATUSES = ['ACTIVE', 'INACTIVE'];
export const ASSIGNMENT_TYPES = ['REGULAR', 'TEMPORARY'];
export const HOLIDAY_TYPES = ['PUBLIC', 'OPTIONAL', 'COMPULSORY'];

/** Stage 7A models (blueprint tables 38–40). */
/** @param {import('sequelize').Sequelize} sequelize */
export function initHrmsModels(sequelize) {
  Entity.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      code: { type: DataTypes.STRING(20), allowNull: false },
      name: { type: DataTypes.STRING(150), allowNull: false },
      entityType: { type: DataTypes.STRING(20), allowNull: false },
      timezone: { type: DataTypes.STRING(64), allowNull: false },
      address: { type: DataTypes.STRING(500), allowNull: true },
      email: { type: DataTypes.STRING(254), allowNull: true },
      phone: { type: DataTypes.STRING(30), allowNull: true },
      logoStorageKey: { type: DataTypes.STRING(64), allowNull: true },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
      defaultShiftId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    { sequelize, tableName: 'entities', modelName: 'Entity' },
  );

  EmployeeEntityAssignment.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      employeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      entityId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      isPrimary: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: false },
      effectiveTo: { type: DataTypes.DATEONLY, allowNull: true },
      createdByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    { sequelize, tableName: 'employee_entity_assignments', modelName: 'EmployeeEntityAssignment' },
  );

  EmployeeModuleAccess.init(
    {
      employeeId: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true },
      tasksEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      hrmsEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: false },
      updatedByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    { sequelize, tableName: 'employee_module_access', modelName: 'EmployeeModuleAccess' },
  );

  // Stage 7B (blueprint tables 41–44). TIME columns come back as 'HH:MM:SS' strings.
  Shift.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      entityId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      code: { type: DataTypes.STRING(20), allowNull: false },
      name: { type: DataTypes.STRING(100), allowNull: false },
      startTime: { type: DataTypes.TIME, allowNull: false },
      endTime: { type: DataTypes.TIME, allowNull: false },
      breakMinutes: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false, defaultValue: 0 },
      expectedMinutes: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false },
      minMinutes: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false },
      isOvernight: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
    },
    { sequelize, tableName: 'shifts', modelName: 'Shift' },
  );

  ShiftWeekday.init(
    {
      shiftId: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true },
      weekdayIso: { type: DataTypes.TINYINT.UNSIGNED, primaryKey: true },
      startTime: { type: DataTypes.TIME, allowNull: true },
      endTime: { type: DataTypes.TIME, allowNull: true },
      breakMinutes: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: true },
      isWeekOff: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    },
    { sequelize, tableName: 'shift_weekdays', modelName: 'ShiftWeekday', timestamps: false },
  );

  EmployeeShiftAssignment.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      employeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      entityId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      shiftId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      assignmentType: { type: DataTypes.STRING(20), allowNull: false },
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: false },
      effectiveTo: { type: DataTypes.DATEONLY, allowNull: true },
      reason: { type: DataTypes.STRING(500), allowNull: true },
      createdByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      endedAt: { type: DataTypes.DATE(3), allowNull: true },
    },
    { sequelize, tableName: 'employee_shift_assignments', modelName: 'EmployeeShiftAssignment' },
  );

  EntityHoliday.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      entityId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      holidayDate: { type: DataTypes.DATEONLY, allowNull: false },
      name: { type: DataTypes.STRING(150), allowNull: false },
      holidayType: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'PUBLIC' },
      isPaid: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      overridesWeekOff: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
    },
    { sequelize, tableName: 'entity_holidays', modelName: 'EntityHoliday' },
  );

  // Stage 7C (blueprint tables 45, 46, 48).
  AttendanceStatus.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      code: { type: DataTypes.STRING(20), allowNull: false },
      label: { type: DataTypes.STRING(60), allowNull: false },
      payCategory: { type: DataTypes.STRING(10), allowNull: false },
      isSystem: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { sequelize, tableName: 'attendance_statuses', modelName: 'AttendanceStatus' },
  );

  AttendancePolicy.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      entityId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      employeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      name: { type: DataTypes.STRING(100), allowNull: false },
      method: { type: DataTypes.STRING(20), allowNull: false },
      fullDayMinutes: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: true },
      halfDayMinutes: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: true },
      breakMethod: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'FIXED' },
      maxBreakMinutes: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: true },
      graceInMinutes: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false, defaultValue: 0 },
      graceOutMinutes: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false, defaultValue: 0 },
      overnightWindowMinutes: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false, defaultValue: 240 },
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: false },
      effectiveTo: { type: DataTypes.DATEONLY, allowNull: true },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
      createdByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    { sequelize, tableName: 'attendance_policies', modelName: 'AttendancePolicy' },
  );

  // A new object per column: Sequelize writes into attribute definitions, so they must never be shared.
  const minutes = () => ({ type: DataTypes.SMALLINT.UNSIGNED, allowNull: false, defaultValue: 0 });
  AttendanceDay.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      employeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      entityId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      attendanceDate: { type: DataTypes.DATEONLY, allowNull: false },
      shiftId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      policyId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      scheduledStartAt: { type: DataTypes.DATE(3), allowNull: true },
      scheduledEndAt: { type: DataTypes.DATE(3), allowNull: true },
      effectiveInAt: { type: DataTypes.DATE(3), allowNull: true },
      effectiveOutAt: { type: DataTypes.DATE(3), allowNull: true },
      breakMinutes: minutes(),
      expectedMinutes: minutes(),
      workedMinutes: minutes(),
      lateMinutes: minutes(),
      lateApplicableMinutes: minutes(),
      earlyMinutes: minutes(),
      earlyApplicableMinutes: minutes(),
      shortMinutes: minutes(),
      payableUnits: {
        type: DataTypes.DECIMAL(4, 2),
        allowNull: false,
        defaultValue: 0,
        get() {
          const value = this.getDataValue('payableUnits');
          return value == null ? null : Number(value);
        },
      },
      statusCode: { type: DataTypes.STRING(20), allowNull: false },
      needsReview: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      reviewReason: { type: DataTypes.STRING(500), allowNull: true },
      hasManualOverride: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      ruleSnapshotJson: jsonColumn('ruleSnapshotJson', { allowNull: false }),
      calculatedAt: { type: DataTypes.DATE(3), allowNull: false },
      rowVersion: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 1 },
    },
    { sequelize, tableName: 'attendance_days', modelName: 'AttendanceDay' },
  );

  // Stage 7D (blueprint tables 47, 49).
  AttendancePunch.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      employeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      entityId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      attendanceDate: { type: DataTypes.DATEONLY, allowNull: false },
      punchAt: { type: DataTypes.DATE(3), allowNull: false },
      punchType: { type: DataTypes.STRING(10), allowNull: false },
      source: { type: DataTypes.STRING(20), allowNull: false },
      importRowId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      createdByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      voidedAt: { type: DataTypes.DATE(3), allowNull: true },
      voidedByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      voidReason: { type: DataTypes.STRING(500), allowNull: true },
    },
    { sequelize, tableName: 'attendance_punches', modelName: 'AttendancePunch', updatedAt: false },
  );

  AttendanceDayRevision.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      attendanceDayId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      actorUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      action: { type: DataTypes.STRING(20), allowNull: false },
      beforeJson: jsonColumn('beforeJson'),
      afterJson: jsonColumn('afterJson', { allowNull: false }),
      reason: { type: DataTypes.STRING(500), allowNull: true },
      requestId: { type: DataTypes.STRING(64), allowNull: true },
    },
    { sequelize, tableName: 'attendance_day_revisions', modelName: 'AttendanceDayRevision', updatedAt: false },
  );

  // Stage 7E (blueprint tables 51, 52).
  const count = () => ({ type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 });
  AttendanceImportBatch.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      entityId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      uploadedByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      originalName: { type: DataTypes.STRING(255), allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false },
      uploadReason: { type: DataTypes.STRING(500), allowNull: false },
      totalRows: count(),
      validRows: count(),
      invalidRows: count(),
      duplicateRows: count(),
      conflictRows: count(),
      decidedByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      decidedAt: { type: DataTypes.DATE(3), allowNull: true },
      decisionRemark: { type: DataTypes.STRING(500), allowNull: true },
    },
    { sequelize, tableName: 'attendance_import_batches', modelName: 'AttendanceImportBatch' },
  );

  AttendanceImportRow.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      batchId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      rowNo: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      employeeCode: { type: DataTypes.STRING(30), allowNull: false },
      employeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      attendanceDate: { type: DataTypes.DATEONLY, allowNull: true },
      inAt: { type: DataTypes.DATE(3), allowNull: true },
      outAt: { type: DataTypes.DATE(3), allowNull: true },
      reason: { type: DataTypes.STRING(500), allowNull: true },
      result: { type: DataTypes.STRING(20), allowNull: false },
      errorMessage: { type: DataTypes.STRING(500), allowNull: true },
    },
    { sequelize, tableName: 'attendance_import_rows', modelName: 'AttendanceImportRow', timestamps: false },
  );

  // Stage 7F (blueprint table 50).
  AttendanceMonthLock.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      entityId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      periodMonth: { type: DataTypes.CHAR(7), allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'OPEN' },
      unresolvedCount: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
      approvedByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      approvedAt: { type: DataTypes.DATE(3), allowNull: true },
      lockedByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      lockedAt: { type: DataTypes.DATE(3), allowNull: true },
      reopenReason: { type: DataTypes.STRING(500), allowNull: true },
      reopenedByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      reopenedAt: { type: DataTypes.DATE(3), allowNull: true },
    },
    { sequelize, tableName: 'attendance_month_locks', modelName: 'AttendanceMonthLock' },
  );
}
