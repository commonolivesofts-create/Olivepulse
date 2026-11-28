import { DataTypes, Model } from 'sequelize';
import { jsonColumn } from './jsonColumn.js';

export class BiometricCollector extends Model {}
export class BiometricDevice extends Model {}
export class BiometricDeviceEntity extends Model {}
export class EmployeeBiometricId extends Model {}
export class BiometricUploadBatch extends Model {}
export class BiometricRawPunch extends Model {}
export class BiometricRecoveryRequest extends Model {}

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

  // Shared devices (blueprint table 61a): every entity a device serves, the owner included.
  BiometricDeviceEntity.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      deviceId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      entityId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      createdByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    { sequelize, tableName: 'biometric_device_entities', modelName: 'BiometricDeviceEntity', updatedAt: false },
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

  // Stage 9B (blueprint tables 63, 64).
  const count = () => ({ type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 });
  BiometricUploadBatch.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      collectorId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      batchKey: { type: DataTypes.STRING(64), allowNull: false },
      receivedAt: { type: DataTypes.DATE(3), allowNull: false },
      recordCount: count(),
      accepted: count(),
      duplicate: count(),
      invalid: count(),
      unmapped: count(),
      skippedBeforeGoLive: count(),
      failed: count(),
    },
    { sequelize, tableName: 'biometric_upload_batches', modelName: 'BiometricUploadBatch', timestamps: false },
  );

  BiometricRawPunch.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      deviceId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      collectorId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      observationKey: { type: DataTypes.STRING(64), allowNull: false },
      deviceEventKey: { type: DataTypes.STRING(64), allowNull: true },
      deviceUserId: { type: DataTypes.STRING(32), allowNull: false },
      deviceTime: { type: DataTypes.STRING(19), allowNull: false },
      punchAt: { type: DataTypes.DATE(3), allowNull: false },
      punchCode: { type: DataTypes.STRING(10), allowNull: true },
      verifyMode: { type: DataTypes.STRING(10), allowNull: true },
      batchId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      receivedAt: { type: DataTypes.DATE(3), allowNull: false, defaultValue: DataTypes.NOW },
      result: { type: DataTypes.STRING(20), allowNull: false },
      employeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      attendancePunchId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      note: { type: DataTypes.STRING(500), allowNull: true },
    },
    { sequelize, tableName: 'biometric_raw_punches', modelName: 'BiometricRawPunch', timestamps: false },
  );

  // Stage 9C (blueprint table 65).
  BiometricRecoveryRequest.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      deviceId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      fromAt: { type: DataTypes.DATE(3), allowNull: false },
      toAt: { type: DataTypes.DATE(3), allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'QUEUED' },
      requestedByUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      pickedAt: { type: DataTypes.DATE(3), allowNull: true },
      finishedAt: { type: DataTypes.DATE(3), allowNull: true },
      resultJson: jsonColumn('resultJson'),
    },
    { sequelize, tableName: 'biometric_recovery_requests', modelName: 'BiometricRecoveryRequest', updatedAt: false },
  );
}
