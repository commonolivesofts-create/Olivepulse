import { DataTypes, Model } from 'sequelize';

export const DATA_SCOPES = ['ALL', 'SELF_AND_DESCENDANTS', 'SELF'];

export class Role extends Model {}
export class UserRole extends Model {}
export class AccessModule extends Model {}
export class Resource extends Model {}
export class Permission extends Model {}
export class RolePermission extends Model {}

const id = { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true };
const fk = (extra = {}) => ({ type: DataTypes.BIGINT.UNSIGNED, allowNull: false, ...extra });

/** @param {import('sequelize').Sequelize} sequelize */
export function initAccessModels(sequelize) {
  Role.init(
    {
      id,
      code: { type: DataTypes.STRING(30), allowNull: false },
      name: { type: DataTypes.STRING(100), allowNull: false },
      dataScope: { type: DataTypes.STRING(30), allowNull: false },
      isSystem: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    },
    { sequelize, tableName: 'roles', modelName: 'Role' },
  );

  UserRole.init(
    { userId: fk({ primaryKey: true }), roleId: fk({ primaryKey: true }) },
    { sequelize, tableName: 'user_roles', modelName: 'UserRole', updatedAt: false },
  );

  // "Module" would clash with Node's own module concept, hence AccessModule.
  AccessModule.init(
    {
      id,
      code: { type: DataTypes.STRING(50), allowNull: false },
      title: { type: DataTypes.STRING(100), allowNull: false },
      sortOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { sequelize, tableName: 'modules', modelName: 'AccessModule' },
  );

  Resource.init(
    {
      id,
      moduleId: fk(),
      parentResourceId: fk({ allowNull: true }),
      code: { type: DataTypes.STRING(80), allowNull: false },
      type: { type: DataTypes.STRING(20), allowNull: false },
      label: { type: DataTypes.STRING(150), allowNull: false },
      active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { sequelize, tableName: 'resources', modelName: 'Resource' },
  );

  Permission.init(
    {
      id,
      resourceId: fk(),
      actionCode: { type: DataTypes.STRING(40), allowNull: false },
      description: { type: DataTypes.STRING(255), allowNull: true },
    },
    { sequelize, tableName: 'permissions', modelName: 'Permission' },
  );

  RolePermission.init(
    { roleId: fk({ primaryKey: true }), permissionId: fk({ primaryKey: true }) },
    { sequelize, tableName: 'role_permissions', modelName: 'RolePermission', updatedAt: false },
  );
}
