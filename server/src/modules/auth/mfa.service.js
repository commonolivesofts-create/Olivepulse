import { createHmac, randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
import { env } from '../../config/env.js';
import { sequelize, Employee, User, UserMfa } from '../../database/models/index.js';
import { recordAudit, auditContext } from '../../services/audit.service.js';
import { sendMail } from '../../services/mail/mail.service.js';
import { mfaChangedEmail } from '../../services/mail/templates.js';
import { canEncryptMfa, decryptMfaSecret, encryptMfaSecret } from '../../services/secretBox.js';
import { safeEqual } from '../../services/token.service.js';
import { base32Encode, generateSecret, otpauthUrl, verifyCode } from '../../services/totp.js';
import { AppError } from '../../utils/AppError.js';
import { logger } from '../../utils/logger.js';

/**
 * Two-step sign-in with an authenticator app (5D-1, decision D-90): optional, for Admins. The secret is stored
 * only encrypted with MFA_SECRET_KEY, the 10 recovery codes only hashed, and the same code never works twice.
 */

const RECOVERY_CODES = 10;
const CHALLENGE_MINUTES = 5;
const fieldError = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);
const wrongCode = () => fieldError('code', 'This code is not correct. Check the time on your phone and try again.');

/** Who may turn it on: Admins (D-90). People who already have it keep it even if their role changes. */
export const mayUseMfa = (auth) => auth.role.code === 'ADMIN';

// ---------- Recovery codes ----------

/** "ABCDE-FGHJK": 10 base32 characters (50 bits), easy to type. */
const newRecoveryCode = () => {
  const text = base32Encode(randomBytes(7)).slice(0, 10);
  return `${text.slice(0, 5)}-${text.slice(5)}`;
};
const normalizeRecovery = (code) =>
  String(code ?? '')
    .replace(/[\s-]/g, '')
    .toUpperCase();
const hashRecovery = (code) =>
  createHmac('sha256', env.auth.hashSecret)
    .update(`mfa-recovery:${normalizeRecovery(code)}`)
    .digest('hex');
export const looksLikeRecoveryCode = (code) => /^[A-Z2-7]{10}$/.test(normalizeRecovery(code));

function makeRecoveryCodes() {
  const codes = Array.from({ length: RECOVERY_CODES }, newRecoveryCode);
  return { codes, stored: codes.map((code) => ({ hash: hashRecovery(code), usedAt: null })) };
}

// ---------- Status ----------

export async function getStatus(auth) {
  const row = await UserMfa.findByPk(auth.user.id);
  return {
    available: mayUseMfa(auth) || Boolean(row?.enabledAt),
    keyConfigured: canEncryptMfa(),
    enabled: Boolean(row?.enabledAt),
    enabledAt: row?.enabledAt ?? null,
    recoveryCodesLeft: row?.enabledAt ? row.recoveryCodesJson.filter((c) => !c.usedAt).length : 0,
  };
}

/** Whether a user must enter a code when signing in. */
export async function isMfaEnabled(userId, { transaction } = {}) {
  const row = await UserMfa.findByPk(userId, { transaction, attributes: ['userId', 'enabledAt'] });
  return Boolean(row?.enabledAt);
}

// ---------- Security emails (never block the change) ----------

async function notify(userId, change, requestId) {
  try {
    const user = await User.findByPk(userId, { include: [{ model: Employee, as: 'employee' }] });
    if (!user) return;
    await sendMail({
      to: user.email,
      ...mfaChangedEmail({ firstName: user.employee.firstName, change, url: env.appUrl }),
    });
  } catch (err) {
    logger.error({ err, userId, requestId }, 'Two-step sign-in security email could not be sent');
  }
}

// ---------- Set-up (password confirmation checked by the route) ----------

/** Starts (or restarts) the set-up: a new secret, shown once as a QR code and as text. */
export async function startSetup(auth, req) {
  if (!mayUseMfa(auth)) throw new AppError(403, 'FORBIDDEN', 'Two-step sign-in is available for Admins.');
  const existing = await UserMfa.findByPk(auth.user.id);
  if (existing?.enabledAt) throw new AppError(409, 'MFA_ALREADY_ON', 'Two-step sign-in is already on.');
  const secret = generateSecret();
  const secretEncrypted = encryptMfaSecret(secret); // refuses when MFA_SECRET_KEY is missing
  await UserMfa.upsert({
    userId: auth.user.id,
    secretEncrypted,
    enabledAt: null,
    lastUsedStep: null,
    recoveryCodesJson: [],
  });
  await recordAudit({
    ...auditContext(req),
    action: 'MFA_SETUP_STARTED',
    resourceType: 'user',
    resourceId: auth.user.id,
  });
  const url = otpauthUrl({ secret, account: auth.user.email });
  const qrSvg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  // Grouped in fours so it is easier to type by hand.
  return { secret: secret.match(/.{1,4}/g).join(' '), otpauthUrl: url, qrSvg };
}

/** Confirms the set-up with a first code and returns the recovery codes — shown this one time only. */
export async function confirmSetup(auth, { code }, req) {
  const row = await UserMfa.findByPk(auth.user.id);
  if (!row || row.enabledAt) throw new AppError(409, 'MFA_NO_SETUP', 'Start the set-up first.');
  const secret = decryptMfaSecret(row.secretEncrypted);
  if (!secret) throw new AppError(409, 'MFA_KEY_MISSING', 'MFA_SECRET_KEY is missing or was changed on the server.');
  const step = verifyCode(secret, code);
  if (step === null) throw wrongCode();
  const { codes, stored } = makeRecoveryCodes();
  await sequelize.transaction(async (transaction) => {
    await row.update({ enabledAt: new Date(), lastUsedStep: step, recoveryCodesJson: stored }, { transaction });
    await recordAudit(
      { ...auditContext(req), action: 'MFA_ENABLED', resourceType: 'user', resourceId: auth.user.id },
      transaction,
    );
  });
  await notify(auth.user.id, 'ENABLED', req.id);
  return { recoveryCodes: codes };
}

// ---------- Checking a code (sign-in, turning off) ----------

/**
 * Checks an authenticator code or a recovery code for a user with two-step sign-in on, and uses it up: the
 * code's step is remembered (no replay), a recovery code is marked used. Returns 'TOTP' or 'RECOVERY_CODE',
 * or null when the code is wrong. Locks the row, so two requests cannot use one code twice.
 */
async function useCode(userId, code, transaction) {
  const row = await UserMfa.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE });
  if (!row?.enabledAt) return null;
  if (looksLikeRecoveryCode(code)) {
    const hash = hashRecovery(code);
    const codes = row.recoveryCodesJson;
    const match = codes.find((c) => !c.usedAt && safeEqual(c.hash, hash));
    if (!match) return null;
    match.usedAt = new Date().toISOString();
    await row.update({ recoveryCodesJson: [...codes] }, { transaction });
    return 'RECOVERY_CODE';
  }
  const secret = decryptMfaSecret(row.secretEncrypted);
  if (!secret) {
    throw new AppError(
      503,
      'MFA_KEY_MISSING',
      'Two-step sign-in cannot be checked: MFA_SECRET_KEY is missing or was changed on the server. Ask the administrator of the server.',
    );
  }
  const step = verifyCode(secret, code, { lastUsedStep: row.lastUsedStep });
  if (step === null) return null;
  await row.update({ lastUsedStep: step }, { transaction });
  return 'TOTP';
}

// ---------- The sign-in challenge (between the password and the code) ----------

const signChallenge = (payload) =>
  createHmac('sha256', env.auth.hashSecret).update(`mfa-challenge:${payload}`).digest('base64url');

/** A 5-minute proof that this user just entered the right password. Stateless, like the reauth token. */
export function issueChallenge(userId) {
  const expiresAt = new Date(Date.now() + CHALLENGE_MINUTES * 60000);
  const payload = `${Number(userId)}.${expiresAt.getTime()}.${randomBytes(9).toString('base64url')}`;
  return { challenge: `${payload}.${signChallenge(payload)}`, expiresAt };
}

/** The user id of a genuine, unexpired challenge, or null. */
export function readChallenge(challenge) {
  if (typeof challenge !== 'string') return null;
  const parts = challenge.split('.');
  if (parts.length !== 4) return null;
  const [userId, expiresAtMs, nonce, signature] = parts;
  if (!(Number(expiresAtMs) > Date.now())) return null;
  if (!safeEqual(signature, signChallenge(`${userId}.${expiresAtMs}.${nonce}`))) return null;
  return Number(userId);
}

/** Uses the code of a sign-in in progress. Returns the method, or null when the code is wrong. */
export async function useSignInCode(userId, code, transaction) {
  const method = await useCode(userId, code, transaction);
  if (method === 'RECOVERY_CODE') {
    await recordAudit(
      { actorUserId: userId, action: 'MFA_RECOVERY_CODE_USED', resourceType: 'user', resourceId: userId },
      transaction,
    );
  }
  return method;
}

export const notifyRecoveryUsed = (userId, requestId) => notify(userId, 'RECOVERY_USED', requestId);

// ---------- Turning off and new recovery codes (password confirmation checked by the route) ----------

export async function disable(auth, { code }, req) {
  await sequelize.transaction(async (transaction) => {
    const method = await useCode(auth.user.id, code, transaction);
    if (!method) throw wrongCode();
    await UserMfa.destroy({ where: { userId: auth.user.id }, transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'MFA_DISABLED',
        resourceType: 'user',
        resourceId: auth.user.id,
        newValue: { method },
      },
      transaction,
    );
  });
  await notify(auth.user.id, 'DISABLED', req.id);
}

export async function replaceRecoveryCodes(auth, { code }, req) {
  const { codes, stored } = makeRecoveryCodes();
  await sequelize.transaction(async (transaction) => {
    const method = await useCode(auth.user.id, code, transaction);
    if (!method) throw wrongCode();
    await UserMfa.update({ recoveryCodesJson: stored }, { where: { userId: auth.user.id }, transaction });
    await recordAudit(
      { ...auditContext(req), action: 'MFA_RECOVERY_CODES_REPLACED', resourceType: 'user', resourceId: auth.user.id },
      transaction,
    );
  });
  await notify(auth.user.id, 'CODES_REPLACED', req.id);
  return { recoveryCodes: codes };
}

// ---------- Removing it for someone else ----------

/**
 * Removes two-step sign-in from another person (lost phone and lost codes). By an Admin in the app
 * (`by: { auth, req }`, with a password confirmation checked by the route — never for themselves), or with
 * the emergency server command (`by: { command: true }`, see scripts/mfa-reset.js). Audited, and the person
 * gets an email. Returns false when they did not have it.
 */
export async function removeFor(userId, by) {
  const row = await UserMfa.findByPk(userId);
  if (!row) return false;
  const viaCommand = Boolean(by.command);
  await sequelize.transaction(async (transaction) => {
    await UserMfa.destroy({ where: { userId }, transaction });
    await recordAudit(
      {
        ...(viaCommand ? { actorUserId: null } : auditContext(by.req)),
        action: viaCommand ? 'MFA_RESET_ON_SERVER' : 'MFA_REMOVED_BY_ADMIN',
        resourceType: 'user',
        resourceId: userId,
        oldValue: { enabledAt: row.enabledAt },
        reason: viaCommand ? 'Emergency command npm run mfa:reset on the server' : (by.reason ?? null),
      },
      transaction,
    );
  });
  await notify(userId, viaCommand ? 'RESET_ON_SERVER' : 'REMOVED_BY_ADMIN', by.req?.id);
  return true;
}
