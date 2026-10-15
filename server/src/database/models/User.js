import { DataTypes, Model } from 'sequelize';

export const USER_STATUSES = ['INVITED', 'ACTIVE', 'DISABLED'];

export class User extends Model {
  /** Never include the password hash when a user is turned into JSON. */
  toJSON() {
    const { passwordHash: _passwordHash, ...rest } = super.toJSON();
    return rest;
  }
}

/** @param {import('sequelize').Sequelize} sequelize */
export function initUser(sequelize) {
  User.init(
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      employeeId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      email: {
        type: DataTypes.STRING(254),
        allowNull: false,
        set(value) {
          this.setDataValue('email', String(value).trim().toLowerCase());
        },
      },
      passwordHash: { type: DataTypes.STRING(255), allowNull: true },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'INVITED' },
      emailVerifiedAt: { type: DataTypes.DATE(3), allowNull: true },
      passwordChangedAt: { type: DataTypes.DATE(3), allowNull: true },
      lastLoginAt: { type: DataTypes.DATE(3), allowNull: true },
    },
    { sequelize, tableName: 'users', modelName: 'User' },
  );
}
