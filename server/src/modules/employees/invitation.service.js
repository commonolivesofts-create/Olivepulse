import { env } from '../../config/env.js';
import { EmailVerificationToken } from '../../database/models/index.js';
import { logger } from '../../utils/logger.js';
import { recordAudit } from '../../services/audit.service.js';
import { generateToken, hashToken } from '../../services/token.service.js';
import { sendMail } from '../../services/mail/mail.service.js';
import { invitationEmail } from '../../services/mail/templates.js';

/**
 * Creates a new activation token for an invited user, cancelling any older unused ones,
 * so only the newest invitation link works. Call inside the transaction of the change.
 * @returns {Promise<{ token: string, expiresAt: Date }>}
 */
export async function issueInvitationToken(userId, { transaction }) {
  await EmailVerificationToken.update({ usedAt: new Date() }, { where: { userId, usedAt: null }, transaction });
  const token = generateToken();
  const expiresAt = new Date(Date.now() + env.auth.inviteTtlHours * 60 * 60 * 1000);
  await EmailVerificationToken.create({ userId, tokenHash: hashToken(token), expiresAt }, { transaction });
  return { token, expiresAt };
}

/**
 * Sends the invitation email after the database change is committed.
 * Never throws: a mail failure is reported back so the Admin can resend (Stage 4 adds queued retries).
 * @returns {Promise<{ sent: boolean, expiresAt: Date }>}
 */
export async function sendInvitation({ user, employee, token, expiresAt, actorUserId, requestId }) {
  const url = `${env.appUrl}/activate?token=${token}`;
  try {
    await sendMail({
      to: user.email,
      ...invitationEmail({ firstName: employee.firstName, url, expiresInHours: env.auth.inviteTtlHours }),
      devNote: `Activation link for ${user.email}: ${url}`,
    });
    await recordAudit({
      actorUserId,
      action: 'INVITATION_SENT',
      resourceType: 'user',
      resourceId: user.id,
      newValue: { email: user.email, expiresAt },
      requestId,
    });
    return { sent: true, expiresAt };
  } catch (err) {
    logger.error({ err, userId: user.id, requestId }, 'Invitation email could not be sent');
    await recordAudit({
      actorUserId,
      action: 'INVITATION_FAILED',
      resourceType: 'user',
      resourceId: user.id,
      newValue: { email: user.email, error: err.code ?? err.message?.slice(0, 200) },
      requestId,
    });
    return { sent: false, expiresAt };
  }
}
