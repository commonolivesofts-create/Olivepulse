import { DataTypes, Model } from 'sequelize';
import { jsonColumn } from './jsonColumn.js';

export class BiometricCollector extends Model {}
export class BiometricDevice extends Model {}
export class EmployeeBiometricId extends Model {}

/** Stage 9A models (blueprint tables 60–62). */
/** @param {import('sequelize').Sequelize} sequelize */
export function initBiometricModels(sequelize) {
  BiometricCollector.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      code: { type: DataTypes.STRING(30), allowNull: false },
      machineLabel: { type: DataTypes.STRING(150), allowNull: false },
      credentialHash: { type: DataTypes.CHAR(64), allowNull: false },
      credentialHint: { type: DataTypes.STRING(8), allowNull: false },
      credentialRotatedAt: { type: DataTypes.DATE(3), allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
      lastHeartbeatAt: { type: DataTypes.DATE(3), allowNull: true },
      heartbeatJson: jsonColumn('heartbeatJson'),
      createdByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    { sequelize, tableName: 'biometric_collectors', modelName: 'BiometricCollector' },
  );

  BiometricDevice.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      entityId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      collectorId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      code: { type: DataTypes.STRING(30), allowNull: false },
      name: { type: DataTypes.STRING(150), allowNull: false },
      model: { type: DataTypes.STRING(100), allowNull: false },
      serialNo: { type: DataTypes.STRING(100), allowNull: true },
      ipAddress: { type: DataTypes.STRING(45), allowNull: false },
      port: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 4370 },
      locationLabel: { type: DataTypes.STRING(150), allowNull: true },
      goLiveAt: { type: DataTypes.DATE(3), allowNull: true },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
      lastConnectedAt: { type: DataTypes.DATE(3), allowNull: true },
      lastEventAt: { type: DataTypes.DATE(3), allowNull: true },
      lastError: { type: DataTypes.STRING(500), allowNull: true },
      retainedCount: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      clockOffsetSeconds: { type: DataTypes.INTEGER, allowNull: true },
      clockCheckedAt: { type: DataTypes.DATE(3), allowNull: true },
    },
    { sequelize, tableName: 'biometric_devices', modelName: 'BiometricDevice' },
  );

  EmployeeBiometricId.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      employeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      deviceId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      deviceUserId: { type: DataTypes.STRING(32), allowNull: false },
      effectiveFrom: { type: DataTypes.DATEONLY, allowNull: false },
      effectiveTo: { type: DataTypes.DATEONLY, allowNull: true },
      createdByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    { sequelize, tableName: 'employee_biometric_ids', modelName: 'EmployeeBiometricId' },
  );
}
