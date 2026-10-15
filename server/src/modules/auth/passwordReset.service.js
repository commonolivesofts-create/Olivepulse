import { Op } from 'sequelize';
import { env } from '../../config/env.js';
import { sequelize, User, Employee, PasswordResetToken } from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';
import { logger } from '../../utils/logger.js';
import { recordAudit } from '../../services/audit.service.js';
import { checkPasswordPolicy, hashPassword } from '../../services/password.service.js';
import { generateToken, hashToken } from '../../services/token.service.js';
import { sendMail } from '../../services/mail/mail.service.js';
import { passwordResetEmail } from '../../services/mail/templates.js';
import { revokeAllSessions } from './session.service.js';

// Do not send another reset email to the same account more often than this (stops inbox flooding).
const RESEND_COOLDOWN_MS = 2 * 60 * 1000;

/**
 * Handles "forgot password" for an email address (AUTH-002).
 * The HTTP response never depends on this work, so it cannot reveal whether the email has an account.
 * @param {string} email
 * @param {{ requestId?: string }} context
 */
export async function requestPasswordReset(email, { requestId } = {}) {
  const user = await User.findOne({
    where: { email: email.trim().toLowerCase() },
    include: [{ model: Employee, as: 'employee' }],
  });

  // Only active accounts can reset. Invited users need a new invitation from their administrator.
  if (!user || user.status !== 'ACTIVE' || user.employee.status !== 'ACTIVE') return;

  const token = generateToken();
  const expiresAt = new Date(Date.now() + env.auth.resetTtlMinutes * 60 * 1000);

  const created = await sequelize.transaction(async (transaction) => {
    // Lock the user row so two simultaneous requests cannot both pass the cooldown check.
    await User.findByPk(user.id, { attributes: ['id'], transaction, lock: transaction.LOCK.UPDATE });
    const recent = await PasswordResetToken.findOne({
      where: { userId: user.id, createdAt: { [Op.gt]: new Date(Date.now() - RESEND_COOLDOWN_MS) } },
      transaction,
    });
    if (recent) return false;

    // Only the newest link works.
    await PasswordResetToken.update({ usedAt: new Date() }, { where: { userId: user.id, usedAt: null }, transaction });
    await PasswordResetToken.create({ userId: user.id, tokenHash: hashToken(token), expiresAt }, { transaction });
    await recordAudit(
      { actorUserId: null, action: 'PASSWORD_RESET_REQUESTED', resourceType: 'user', resourceId: user.id, requestId },
      transaction,
    );
    return true;
  });
  if (!created) return;

  const url = `${env.appUrl}/reset-password?token=${token}`;
  await sendMail({
    to: user.email,
    ...passwordResetEmail({
      firstName: user.employee.firstName,
      url,
      expiresInMinutes: env.auth.resetTtlMinutes,
    }),
    devNote: `Password reset link: ${url}`,
  });
}

/** Runs requestPasswordReset in the background and logs (but never reports) failures. */
export function requestPasswordResetInBackground(email, context) {
  return requestPasswordReset(email, context).catch((err) => {
    logger.error({ err, requestId: context?.requestId }, 'Password reset request failed');
  });
}

/**
 * Sets a new password with a reset link token. Signs the user out everywhere.
 * @param {{ token: string, password: string }} input
 * @param {import('express').Request} req
 */
export async function resetPassword({ token, password }, req) {
  const invalid = () =>
    new AppError(400, 'INVALID_TOKEN', 'This reset link is invalid or has expired. Please request a new one.');

  const record = await PasswordResetToken.findOne({
    where: { tokenHash: hashToken(token), usedAt: null, expiresAt: { [Op.gt]: new Date() } },
    include: [{ model: User, as: 'user', include: [{ model: Employee, as: 'employee' }] }],
  });
  if (!record || record.user.status !== 'ACTIVE' || record.user.employee.status !== 'ACTIVE') throw invalid();

  const { user } = record;
  const problems = checkPasswordPolicy(password, { email: user.email });
  if (problems.length > 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Some fields are not valid.',
      problems.map((message) => ({ field: 'password', message })),
    );
  }
  const passwordHash = await hashPassword(password);

  await sequelize.transaction(async (transaction) => {
    const now = new Date();
    const [claimed] = await PasswordResetToken.update(
      { usedAt: now },
      { where: { id: record.id, usedAt: null }, transaction },
    );
    if (claimed === 0) throw invalid();

    await PasswordResetToken.update({ usedAt: now }, { where: { userId: user.id, usedAt: null }, transaction });
    await user.update({ passwordHash, passwordChangedAt: now }, { transaction });
    const revoked = await revokeAllSessions(user.id, 'PASSWORD_RESET', { transaction });
    await recordAudit(
      {
        actorUserId: user.id,
        action: 'PASSWORD_RESET_COMPLETED',
        resourceType: 'user',
        resourceId: user.id,
        newValue: { sessionsRevoked: revoked },
        requestId: req.id,
      },
      transaction,
    );
  });
}
