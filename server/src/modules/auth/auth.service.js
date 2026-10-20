import { Op } from 'sequelize';
import { sequelize, User, Employee, EmailVerificationToken } from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit, auditContext } from '../../services/audit.service.js';
import { hashToken } from '../../services/token.service.js';
import { loginThrottle } from '../../services/loginThrottle.service.js';
import { issueReauthToken } from '../../services/reauth.service.js';
import {
  checkPasswordPolicy,
  hashPassword,
  verifyPassword,
  verifyAgainstDummy,
} from '../../services/password.service.js';
import { createSession, loadAuthContext, revokeAllSessions, revokeSession } from './session.service.js';
import { isMfaEnabled, issueChallenge, notifyRecoveryUsed, readChallenge, useSignInCode } from './mfa.service.js';

const INVALID_CREDENTIALS = () => new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');

/** Throws a VALIDATION_ERROR for the password field when the policy is not met. */
function assertPasswordPolicy(password, email, field = 'password') {
  const problems = checkPasswordPolicy(password, { email });
  if (problems.length > 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Some fields are not valid.',
      problems.map((message) => ({ field, message })),
    );
  }
}

/**
 * Signs a user in. Returns the session token for the cookie — or, when the user has two-step sign-in on
 * (5D-1), { mfaRequired, challenge, expiresAt } and no session: the code is checked by verifyMfaLogin.
 * Every failure returns the same message, so attackers cannot tell which emails have accounts.
 */
export async function login({ email, password }, req) {
  const audit = auditContext(req);
  // Per-account slowdown (A-1): while this address must wait, the password is not even checked.
  loginThrottle.check(email);
  const user = await User.findOne({
    where: { email: email.trim().toLowerCase() },
    include: [{ model: Employee, as: 'employee' }],
  });

  if (!user) {
    await verifyAgainstDummy(password);
    loginThrottle.recordFailure(email);
    await recordAudit({
      ...audit,
      action: 'LOGIN_FAILED',
      resourceType: 'user',
      newValue: { reason: 'UNKNOWN_EMAIL', email: email.trim().toLowerCase().slice(0, 254) },
    });
    throw INVALID_CREDENTIALS();
  }

  const passwordOk = await verifyPassword(user.passwordHash, password);
  if (!passwordOk) {
    loginThrottle.recordFailure(email);
    await recordAudit({
      ...audit,
      action: 'LOGIN_FAILED',
      resourceType: 'user',
      resourceId: user.id,
      newValue: { reason: user.passwordHash ? 'WRONG_PASSWORD' : 'NOT_ACTIVATED' },
    });
    throw INVALID_CREDENTIALS();
  }
  loginThrottle.recordSuccess(email);

  // Only someone who knows the correct password learns that the account is disabled.
  const context = await loadAuthContext(user.id);
  if (!context) {
    await recordAudit({
      ...audit,
      action: 'LOGIN_FAILED',
      resourceType: 'user',
      resourceId: user.id,
      newValue: { reason: 'ACCOUNT_DISABLED' },
    });
    throw new AppError(403, 'ACCOUNT_DISABLED', 'This account is not active. Please contact your administrator.');
  }

  if (await isMfaEnabled(user.id)) {
    await recordAudit({
      ...audit,
      actorUserId: user.id,
      action: 'LOGIN_CODE_REQUESTED',
      resourceType: 'user',
      resourceId: user.id,
    });
    return { mfaRequired: true, ...issueChallenge(user.id) };
  }
  return sequelize.transaction((transaction) => startSession(user, context, req, transaction));
}

/** Creates the session after a successful sign-in (with or without a code). */
async function startSession(user, context, req, transaction, method = null) {
  const { token, session } = await createSession(user, req, transaction);
  user.lastLoginAt = new Date();
  await user.save({ fields: ['lastLoginAt'], transaction });
  await recordAudit(
    {
      ...auditContext(req),
      actorUserId: user.id,
      action: 'LOGIN_SUCCEEDED',
      resourceType: 'user',
      resourceId: user.id,
      ...(method ? { newValue: { secondStep: method } } : {}),
    },
    transaction,
  );
  return { token, session, context };
}

const INVALID_CHALLENGE = () =>
  new AppError(401, 'MFA_CHALLENGE_EXPIRED', 'Your sign-in took too long. Please enter your email and password again.');

/**
 * Second sign-in step (5D-1): the challenge from login() plus a 6-digit code or a recovery code.
 * The account is checked again (it may have been disabled in the meantime).
 */
export async function verifyMfaLogin({ challenge, code }, req) {
  const userId = readChallenge(challenge);
  if (!userId) throw INVALID_CHALLENGE();
  const user = await User.findByPk(userId, { include: [{ model: Employee, as: 'employee' }] });
  const context = user && (await loadAuthContext(user.id));
  if (!context) throw INVALID_CHALLENGE();

  const result = await sequelize.transaction(async (transaction) => {
    const method = await useSignInCode(user.id, code, transaction);
    if (!method) return null;
    return { method, ...(await startSession(user, context, req, transaction, method)) };
  });
  if (!result) {
    await recordAudit({
      ...auditContext(req),
      action: 'LOGIN_FAILED',
      resourceType: 'user',
      resourceId: user.id,
      newValue: { reason: 'WRONG_CODE' },
    });
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
      { field: 'code', message: 'This code is not correct. Check the time on your phone and try again.' },
    ]);
  }
  if (result.method === 'RECOVERY_CODE') await notifyRecoveryUsed(user.id, req.id);
  return result;
}

/** Signs out the current session. */
export async function logout(req) {
  await sequelize.transaction(async (transaction) => {
    await revokeSession(req.auth.session, 'LOGOUT', { transaction });
    await recordAudit(
      { ...auditContext(req), action: 'LOGOUT', resourceType: 'user', resourceId: req.auth.user.id },
      transaction,
    );
  });
}

/** Signs out every session of the current user, or every other session when keepCurrent is true. */
export async function revokeOwnSessions(req, { keepCurrent }) {
  return sequelize.transaction(async (transaction) => {
    const count = await revokeAllSessions(req.auth.user.id, keepCurrent ? 'SIGNED_OUT_OTHERS' : 'LOGOUT_ALL', {
      exceptSessionId: keepCurrent ? req.auth.session.id : undefined,
      transaction,
    });
    await recordAudit(
      {
        ...auditContext(req),
        action: keepCurrent ? 'SESSIONS_REVOKED_OTHERS' : 'LOGOUT_ALL',
        resourceType: 'user',
        resourceId: req.auth.user.id,
        newValue: { revoked: count },
      },
      transaction,
    );
    return count;
  });
}

/**
 * Activates an invited account with the one-time link token and the chosen password.
 * The token becomes unusable afterwards; other unused activation links for the user are cancelled.
 */
export async function activateAccount({ token, password }, req) {
  const record = await EmailVerificationToken.findOne({
    where: { tokenHash: hashToken(token), usedAt: null, expiresAt: { [Op.gt]: new Date() } },
    include: [{ model: User, as: 'user', include: [{ model: Employee, as: 'employee' }] }],
  });
  if (!record || record.user.status !== 'INVITED' || record.user.employee.status !== 'ACTIVE') {
    throw new AppError(
      400,
      'INVALID_TOKEN',
      'This activation link is invalid or has expired. Ask your administrator for a new one.',
    );
  }

  const { user } = record;
  assertPasswordPolicy(password, user.email);
  const passwordHash = await hashPassword(password);

  await sequelize.transaction(async (transaction) => {
    const now = new Date();
    // Conditional update: if two requests race with the same link, only one can succeed.
    const [claimed] = await EmailVerificationToken.update(
      { usedAt: now },
      { where: { id: record.id, usedAt: null }, transaction },
    );
    if (claimed === 0) {
      throw new AppError(400, 'INVALID_TOKEN', 'This activation link has already been used.');
    }
    await EmailVerificationToken.update({ usedAt: now }, { where: { userId: user.id, usedAt: null }, transaction });
    await user.update(
      { passwordHash, status: 'ACTIVE', emailVerifiedAt: now, passwordChangedAt: now },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        actorUserId: user.id,
        action: 'ACCOUNT_ACTIVATED',
        resourceType: 'user',
        resourceId: user.id,
        oldValue: { status: 'INVITED' },
        newValue: { status: 'ACTIVE' },
      },
      transaction,
    );
  });
}

/**
 * Confirms the signed-in user's password before a sensitive change (decision D-15)
 * and returns a 15-minute confirmation token for this session.
 */
export async function confirmPassword({ password }, req) {
  const user = await User.findByPk(req.auth.user.id);
  const ok = await verifyPassword(user.passwordHash, password);
  await recordAudit({
    ...auditContext(req),
    action: ok ? 'REAUTH_SUCCEEDED' : 'REAUTH_FAILED',
    resourceType: 'user',
    resourceId: user.id,
  });
  if (!ok) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
      { field: 'password', message: 'This password is not correct.' },
    ]);
  }
  return issueReauthToken(req.auth.session.id);
}

/** Changes the signed-in user's password and signs out their other devices. */
export async function changePassword({ currentPassword, newPassword }, req) {
  const user = await User.findByPk(req.auth.user.id);
  const currentOk = await verifyPassword(user.passwordHash, currentPassword);
  if (!currentOk) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
      { field: 'currentPassword', message: 'Your current password is not correct.' },
    ]);
  }
  if (currentPassword === newPassword) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
      { field: 'newPassword', message: 'Choose a password different from your current one.' },
    ]);
  }
  assertPasswordPolicy(newPassword, user.email, 'newPassword');
  const passwordHash = await hashPassword(newPassword);

  return sequelize.transaction(async (transaction) => {
    await user.update({ passwordHash, passwordChangedAt: new Date() }, { transaction });
    const revoked = await revokeAllSessions(user.id, 'PASSWORD_CHANGED', {
      exceptSessionId: req.auth.session.id,
      transaction,
    });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'PASSWORD_CHANGED',
        resourceType: 'user',
        resourceId: user.id,
        newValue: { otherSessionsRevoked: revoked },
      },
      transaction,
    );
    return { otherSessionsRevoked: revoked };
  });
}
