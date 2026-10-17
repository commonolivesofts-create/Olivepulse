import { DataTypes, Model } from 'sequelize';
import { jsonColumn } from './jsonColumn.js';

export class AuthSession extends Model {}
export class PasswordResetToken extends Model {}
export class EmailVerificationToken extends Model {}
export class UserMfa extends Model {}

const id = { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true };
const userId = { type: DataTypes.BIGINT.UNSIGNED, allowNull: false };

/** @param {import('sequelize').Sequelize} sequelize */
export function initAuthModels(sequelize) {
  AuthSession.init(
    {
      id,
      userId,
      sessionTokenHash: { type: DataTypes.CHAR(64), allowNull: false },
      expiresAt: { type: DataTypes.DATE(3), allowNull: false },
      lastSeenAt: { type: DataTypes.DATE(3), allowNull: false },
      revokedAt: { type: DataTypes.DATE(3), allowNull: true },
      revokedReason: { type: DataTypes.STRING(40), allowNull: true },
      deviceLabel: { type: DataTypes.STRING(100), allowNull: true },
      userAgentHash: { type: DataTypes.CHAR(64), allowNull: true },
      ipHash: { type: DataTypes.CHAR(64), allowNull: true },
    },
    { sequelize, tableName: 'auth_sessions', modelName: 'AuthSession', updatedAt: false },
  );

  const tokenAttributes = {
    id,
    userId,
    tokenHash: { type: DataTypes.CHAR(64), allowNull: false },
    expiresAt: { type: DataTypes.DATE(3), allowNull: false },
    usedAt: { type: DataTypes.DATE(3), allowNull: true },
  };

  PasswordResetToken.init(tokenAttributes, {
    sequelize,
    tableName: 'password_reset_tokens',
    modelName: 'PasswordResetToken',
    updatedAt: false,
  });

  EmailVerificationToken.init(tokenAttributes, {
    sequelize,
    tableName: 'email_verification_tokens',
    modelName: 'EmailVerificationToken',
    updatedAt: false,
  });

  // Two-step sign-in with an authenticator app (5D-1, D-90). One row per user.
  UserMfa.init(
    {
      userId: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true },
      secretEncrypted: { type: DataTypes.TEXT, allowNull: false },
      enabledAt: { type: DataTypes.DATE(3), allowNull: true },
      lastUsedStep: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      recoveryCodesJson: jsonColumn('recoveryCodesJson', { allowNull: false }),
    },
    { sequelize, tableName: 'user_mfa', modelName: 'UserMfa' },
  );
}
