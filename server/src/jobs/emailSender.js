import { Op, QueryTypes, UniqueConstraintError } from 'sequelize';
import { env } from '../config/env.js';
import {
  sequelize,
  Employee,
  Notification,
  NotificationDelivery,
  NotificationPreference,
  Role,
  User,
} from '../database/models/index.js';
import { DEFAULT_EMAILS, renderEmail } from '../services/emailTemplates.js';
import { sendMail } from '../services/mail/mail.service.js';
import { getRules, notificationLink, notifyOnce } from '../services/notifications.service.js';
import { logger } from '../utils/logger.js';
import { formatWorkDate } from '../utils/workTime.js';
import { slotStart } from './scheduler.js';

/**
 * The email channel (NOT-002, NOT-003, decisions D-66 … D-68). For each recent notification whose rule has
 * email switched on, and whose recipient has not switched it off, the worker sends one email to that person
 * only. Every attempt is a row in notification_deliveries:
 *   SENDING → SENT, or FAILED and retried after 1, 5, 30 and 120 minutes, then GAVE_UP after 5 attempts.
 *   SKIPPED = not sent on purpose (email off for this rule, the person's preference, inactive person).
 * A worker claims an attempt by inserting its row (unique notification + attempt number), so two workers
 * can never send the same email twice.
 */
export const MAX_ATTEMPTS = 5;
const WAIT_BEFORE_ATTEMPT_MIN = [0, 1, 5, 30, 120]; // attempt 1 … 5
const LOOKBACK_MS = 48 * 3600000; // turning email on never emails old notifications
const STUCK_MS = 10 * 60000; // a SENDING row this old was interrupted (worker stopped mid-send)
const BATCH = 50;

/** The work date in a daily-report notification's key ("…:2026-10-16…"), shown as "16 Oct 2026". */
function workDateOf(notification) {
  const match = /\d{4}-\d{2}-\d{2}/.exec(notification.idempotencyKey);
  return match ? formatWorkDate(match[0]) : '';
}

async function candidates(now) {
  const rows = await sequelize.query(
    `SELECT n.id FROM notifications n
     JOIN notification_rules r ON r.event_code = n.event_code
     WHERE n.created_at >= :since
       AND NOT EXISTS (SELECT 1 FROM notification_deliveries d
                       WHERE d.notification_id = n.id AND d.status IN ('SENT', 'GAVE_UP', 'SKIPPED'))
     ORDER BY n.id ASC LIMIT :limit`,
    { replacements: { since: new Date(now.getTime() - LOOKBACK_MS), limit: BATCH }, type: QueryTypes.SELECT },
  );
  return rows.map((row) => Number(row.id));
}

/** Inserts the attempt row; returns null when another worker already claimed it. */
async function claim(notificationId, attemptNo, status, errorCode = null) {
  try {
    return await NotificationDelivery.create({ notificationId, channel: 'EMAIL', attemptNo, status, errorCode });
  } catch (err) {
    if (err instanceof UniqueConstraintError) return null;
    throw err;
  }
}

/**
 * Sends due emails. Returns counts for the worker log.
 * `send` can be replaced in tests (e.g. to make sending fail); it defaults to the real mail service.
 */
export async function sendPendingEmails({ now = new Date(), send = sendMail } = {}) {
  const ids = await candidates(now);
  if (ids.length === 0) return { sent: 0, failed: 0, skipped: 0 };
  const rules = await getRules();
  const result = { sent: 0, failed: 0, skipped: 0 };

  for (const id of ids) {
    const notification = await Notification.findByPk(id, {
      include: [
        {
          model: User,
          as: 'recipient',
          include: [{ model: Employee, as: 'employee', attributes: ['firstName', 'displayName', 'status'] }],
        },
      ],
    });
    const attempts = await NotificationDelivery.findAll({
      where: { notificationId: id },
      order: [['attemptNo', 'DESC']],
    });
    const last = attempts[0];
    const nextNo = (last?.attemptNo ?? 0) + 1;

    if (last?.status === 'SENDING') {
      if (now - new Date(last.attemptedAt) < STUCK_MS) continue; // another worker is sending it right now
      await last.update({ status: 'FAILED', errorCode: 'INTERRUPTED' });
    }

    // Not sent on purpose: record it once so it is not looked at again.
    const rule = rules.get(notification.eventCode);
    const user = notification.recipient;
    let skip = null;
    if (!rule?.enabled || !rule.channelConfig?.email) skip = 'EMAIL_OFF';
    else if (!user || user.status !== 'ACTIVE' || user.employee?.status !== 'ACTIVE') skip = 'RECIPIENT_INACTIVE';
    else {
      const preference = await NotificationPreference.findOne({
        where: { userId: user.id, eventCode: notification.eventCode },
      });
      if (preference && !preference.emailEnabled) skip = 'PREFERENCE_OFF';
    }
    if (skip) {
      if (await claim(id, nextNo, 'SKIPPED', skip)) result.skipped += 1;
      continue;
    }

    // Retry with backoff after a failure.
    if (last && last.status !== 'SENT') {
      const waitMs = WAIT_BEFORE_ATTEMPT_MIN[Math.min(nextNo, MAX_ATTEMPTS) - 1] * 60000;
      if (now - new Date(last.attemptedAt) < waitMs) continue;
    }

    const attempt = await claim(id, nextNo, 'SENDING');
    if (!attempt) continue;
    const defaults = DEFAULT_EMAILS[notification.eventCode];
    const template = {
      subject: rule.channelConfig.emailSubject ?? defaults.subject,
      body: rule.channelConfig.emailBody ?? defaults.body,
    };
    const link = `${env.appUrl}${notificationLink(notification.entityType, notification.entityId) ?? '/notifications'}`;
    const email = renderEmail(template, {
      firstName: user.employee.firstName ?? user.employee.displayName,
      link,
      workDate: workDateOf(notification),
      appUrl: env.appUrl,
    });
    try {
      // To this person only, never a list (NOT-003).
      await send({ to: user.email, subject: email.subject, text: email.text });
      await attempt.update({ status: 'SENT', sentAt: new Date() });
      result.sent += 1;
    } catch (err) {
      const errorCode = String(err.code ?? 'ERROR').slice(0, 100);
      const final = nextNo >= MAX_ATTEMPTS;
      await attempt.update({ status: final ? 'GAVE_UP' : 'FAILED', errorCode });
      logger.warn({ notificationId: id, attempt: nextNo, errorCode, detail: err.message }, 'Email failed');
      result.failed += 1;
    }
  }
  return result;
}

const ALERT_EVERY_MINUTES = 6 * 60;
const ALERT_AFTER_FAILURES = 3;

/** True when the last 3 email attempts all failed. Also used by the server monitor (npm run monitor). */
export async function emailLooksBroken() {
  const latest = await NotificationDelivery.findAll({
    where: { status: { [Op.in]: ['SENT', 'FAILED', 'GAVE_UP'] } },
    order: [
      ['attemptedAt', 'DESC'],
      ['id', 'DESC'],
    ],
    limit: ALERT_AFTER_FAILURES,
    attributes: ['status'],
  });
  const failed = latest.filter((d) => d.status !== 'SENT').length;
  return latest.length >= ALERT_AFTER_FAILURES && failed >= ALERT_AFTER_FAILURES;
}

/**
 * Tells every active Admin in the app — not by email, which is what is broken — when the last 3 email attempts
 * all failed (NOT-003). At most once every 6 hours per Admin.
 */
export async function alertAdminsIfEmailFailing({ now = new Date() } = {}) {
  if (!(await emailLooksBroken())) return 0;

  const admins = await User.findAll({
    where: { status: 'ACTIVE' },
    include: [{ model: Role, as: 'roles', where: { code: 'ADMIN' }, attributes: [] }],
  });
  const slot = slotStart(now, ALERT_EVERY_MINUTES).toISOString();
  let created = 0;
  for (const admin of admins) {
    created += Number(
      await notifyOnce({
        recipientUserId: admin.id,
        eventCode: 'EMAIL_FAILING',
        entityType: 'email_settings',
        entityId: null,
        title: 'Emails are not being sent',
        body: 'The last emails could not be sent. Check Administration → Email and send a test email.',
        key: `EMAIL_FAILING:${admin.id}:${slot}`,
      }),
    );
  }
  return created;
}
