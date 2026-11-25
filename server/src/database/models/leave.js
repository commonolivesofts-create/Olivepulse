import { DataTypes, Model } from 'sequelize';

export const LEAVE_ENTRY_TYPES = ['OPENING', 'ACCRUAL', 'CARRY_FORWARD', 'EXPIRY', 'USE', 'REVERSAL', 'ADJUSTMENT'];
export const ACCRUAL_CYCLES = ['YEARLY', 'MONTHLY', 'NONE'];

export class LeaveType extends Model {}
export class LeavePolicy extends Model {}
export class LeaveLedgerEntry extends Model {}
export class LeaveRequest extends Model {}
export class LeaveRequestDay extends Model {}
export class LeaveRequestHistory extends Model {}
export class LeaveRequestAttachment extends Model {}

export const REQUEST_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'];

/** DECIMAL comes back from MySQL / MariaDB as a string; read it as a number. */
const decimal = (name, precision, scale, allowNull) => ({
  type: DataTypes.DECIMAL(precision, scale),
  allowNull,
  get() {
    const value = this.getDataValue(name);
    return value == null ? null : Number(value);
  },
});

/** Stage 8A models (blueprint tables 53–55). */
/** @param {import('sequelize').Sequelize} sequelize */
export function initLeaveModels(sequelize) {
  LeaveType.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      entityId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      code: { type: DataTypes.STRING(20), allowNull: false },
      name: { type: DataTypes.STRING(100), allowNull: false },
      isPaid: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      allowsHalfDay: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      countsNonWorkingDays: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      allowNegativeBalance: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
    },
    { sequelize, tableName: 'leave_types', modelName: 'LeaveType' },
  );

  LeavePolicy.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      entityId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      leaveTypeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      employeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      entitlementDays: decimal('entitlementDays', 5, 2, false),
      accrualCycle: { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'YEARLY' },
      maxBalance: decimal('maxBalance', 5, 2, true),
      carryForwardMax: decimal('carryForwardMax', 5, 2, true),
      isPaidOverride: { type: DataTypes.BOOLEAN, allowNull: true },
      minServiceDays: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: true },
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: false },
      effectiveTo: { type: DataTypes.DATEONLY, allowNull: true },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
      createdByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    { sequelize, tableName: 'leave_policies', modelName: 'LeavePolicy' },
  );

  LeaveLedgerEntry.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      employeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      entityId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      leaveTypeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      entryType: { type: DataTypes.STRING(20), allowNull: false },
      units: decimal('units', 6, 2, false),
      effectiveDate: { type: DataTypes.DATEONLY, allowNull: false },
      periodKey: { type: DataTypes.STRING(10), allowNull: true },
      leaveRequestId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      reason: { type: DataTypes.STRING(500), allowNull: true },
      createdByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    { sequelize, tableName: 'leave_ledger_entries', modelName: 'LeaveLedgerEntry', updatedAt: false },
  );

  // Stage 8C (blueprint tables 56–59).
  LeaveRequest.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      requestNo: { type: DataTypes.STRING(20), allowNull: false },
      employeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      entityId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      leaveTypeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      fromDate: { type: DataTypes.DATEONLY, allowNull: false },
      toDate: { type: DataTypes.DATEONLY, allowNull: false },
      fromPart: { type: DataTypes.STRING(15), allowNull: false, defaultValue: 'FULL' },
      toPart: { type: DataTypes.STRING(15), allowNull: false, defaultValue: 'FULL' },
      units: decimal('units', 5, 2, false),
      isPaid: { type: DataTypes.BOOLEAN, allowNull: false },
      reason: { type: DataTypes.STRING(1000), allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'PENDING' },
      approverUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      decidedAt: { type: DataTypes.DATE(3), allowNull: true },
      decisionRemark: { type: DataTypes.STRING(500), allowNull: true },
      cancelledAt: { type: DataTypes.DATE(3), allowNull: true },
      cancelReason: { type: DataTypes.STRING(500), allowNull: true },
      rowVersion: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 1 },
    },
    { sequelize, tableName: 'leave_requests', modelName: 'LeaveRequest' },
  );

  LeaveRequestDay.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      leaveRequestId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      employeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      leaveDate: { type: DataTypes.DATEONLY, allowNull: false },
      part: { type: DataTypes.STRING(15), allowNull: false },
      units: decimal('units', 3, 2, false),
      active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { sequelize, tableName: 'leave_request_days', modelName: 'LeaveRequestDay', timestamps: false },
  );

  LeaveRequestHistory.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      leaveRequestId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      fromStatus: { type: DataTypes.STRING(20), allowNull: true },
      toStatus: { type: DataTypes.STRING(20), allowNull: false },
      actorUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      remark: { type: DataTypes.STRING(500), allowNull: true },
    },
    { sequelize, tableName: 'leave_request_history', modelName: 'LeaveRequestHistory', updatedAt: false },
  );

  LeaveRequestAttachment.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      leaveRequestId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      uploadedByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      storageKey: { type: DataTypes.STRING(64), allowNull: false },
      originalName: { type: DataTypes.STRING(255), allowNull: false },
      mimeType: { type: DataTypes.STRING(100), allowNull: false },
      byteSize: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      checksum: { type: DataTypes.CHAR(64), allowNull: false },
      deletedAt: { type: DataTypes.DATE(3), allowNull: true },
      deletedByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    { sequelize, tableName: 'leave_request_attachments', modelName: 'LeaveRequestAttachment', updatedAt: false },
  );
}
