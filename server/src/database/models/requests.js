import { DataTypes, Model } from 'sequelize';

export class RequestType extends Model {}
export class ApprovalStep extends Model {}
export class ApprovalDelegation extends Model {}

export const REQUEST_KINDS = ['REGULARIZATION', 'SHIFT_CHANGE', 'OVERTIME', 'COMP_OFF', 'GENERAL'];
export const APPROVER_KINDS = ['REPORTING_MANAGER', 'ROLE', 'EMPLOYEE'];

const pk = () => ({ type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true });
const ref = (allowNull = false) => ({ type: DataTypes.BIGINT.UNSIGNED, allowNull });
const status = () => ({ type: DataTypes.STRING(20), allowNull: false, defaultValue: 'ACTIVE' });

/** Stage 12 models (blueprint tables 104–109). */
/** @param {import('sequelize').Sequelize} sequelize */
export function initRequestModels(sequelize) {
  RequestType.init(
    {
      id: pk(),
      code: { type: DataTypes.STRING(20), allowNull: false },
      name: { type: DataTypes.STRING(100), allowNull: false },
      kind: { type: DataTypes.STRING(20), allowNull: false },
      needsAttachment: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      isSystem: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      status: status(),
    },
    { sequelize, tableName: 'request_types', modelName: 'RequestType' },
  );
  ApprovalStep.init(
    {
      id: pk(),
      entityId: ref(),
      requestTypeId: ref(),
      stepOrder: { type: DataTypes.TINYINT.UNSIGNED, allowNull: false },
      approverKind: { type: DataTypes.STRING(20), allowNull: false },
      approverRoleCode: { type: DataTypes.STRING(20), allowNull: true },
      approverEmployeeId: ref(true),
      status: status(),
    },
    { sequelize, tableName: 'approval_steps', modelName: 'ApprovalStep' },
  );
  ApprovalDelegation.init(
    {
      id: pk(),
      delegatorEmployeeId: ref(),
      delegateEmployeeId: ref(),
      fromDate: { type: DataTypes.DATEONLY, allowNull: false },
      toDate: { type: DataTypes.DATEONLY, allowNull: false },
      requestTypeId: ref(true),
      reason: { type: DataTypes.STRING(500), allowNull: false },
      createdByUserId: ref(true),
      revokedAt: { type: DataTypes.DATE(3), allowNull: true },
    },
    { sequelize, tableName: 'approval_delegations', modelName: 'ApprovalDelegation', updatedAt: false },
  );
}
