import { DataTypes, Model } from 'sequelize';

export const LEAVE_ENTRY_TYPES = ['OPENING', 'ACCRUAL', 'CARRY_FORWARD', 'EXPIRY', 'USE', 'REVERSAL', 'ADJUSTMENT'];
export const ACCRUAL_CYCLES = ['YEARLY', 'MONTHLY', 'NONE'];

export class LeaveType extends Model {}
export class LeavePolicy extends Model {}
export class LeaveLedgerEntry extends Model {}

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
}
