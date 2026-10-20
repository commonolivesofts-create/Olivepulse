import { Op, UniqueConstraintError } from 'sequelize';
import { removeFile } from '../services/attachments/storage.js';
import {
  sequelize,
  AuthSession,
  DailyReportAttachment,
  EmailVerificationToken,
  JobExecution,
  Notification,
  NotificationDelivery,
  NotificationOutbox,
  PasswordResetToken,
  TaskAttachment,
} from '../database/models/index.js';

/** Start of the time slot that contains `now` (e.g. 5-minute slots: 13:00, 13:05 …). */
export const slotStart = (now, minutes) => new Date(Math.floor(now.getTime() / (minutes * 60000)) * minutes * 60000);

/**
 * Runs `work` once for a logical key such as "REMINDERS:2026-10-16T13:05:00.000Z" (NOT-001). The unique key
 * in job_executions means a second worker — or a second run after a restart — skips the slot instead of
 * repeating it. Each run is recorded with its result, which the System status page shows.
 * @returns {Promise<{ skipped: true } | { skipped: false, detail: object }>}
 */
export async function runOnce(jobCode, logicalKey, scheduledFor, work) {
  let run;
  try {
    run = await JobExecution.create({ jobCode, logicalKey, scheduledFor, startedAt: new Date(), status: 'RUNNING' });
  } catch (err) {
    if (err instanceof UniqueConstraintError) return { skipped: true };
    throw err;
  }
  try {
    const detail = await work();
    await run.update({ status: 'SUCCEEDED', finishedAt: new Date(), detailJson: detail });
    return { skipped: false, detail };
  } catch (err) {
    await run.update({ status: 'FAILED', finishedAt: new Date(), detailJson: { error: err.message } });
    throw err;
  }
}

const KEEP_DAYS = 30;
const KEEP_READ_NOTIFICATION_DAYS = 365;
const DAY = 86400000;

/**
 * Daily housekeeping and the retention rules (D-92), run by the worker once a day:
 *  - job records and sent outbox events: 30 days;
 *  - ended sessions (signed out, revoked or past their absolute end) and used or expired activation and
 *    password-reset links: 30 days after they ended;
 *  - notifications that were READ more than 12 months ago, with their email-log rows (unread ones are kept);
 *  - removed attachments: the file is deleted from disk 30 days after it was removed (D-110); its row stays;
 *  - audit logs, daily reports, tasks and saved days are never removed.
 * The time used is never later than the real time, so pretending a future time (worker:once --now) cannot delete early.
 */
export async function housekeeping(now = new Date()) {
  const at = new Date(Math.min(now.getTime(), Date.now()));
  const before = new Date(at.getTime() - KEEP_DAYS * DAY);
  const readBefore = new Date(at.getTime() - KEEP_READ_NOTIFICATION_DAYS * DAY);
  const ended = { [Op.or]: [{ revokedAt: { [Op.lt]: before } }, { expiresAt: { [Op.lt]: before } }] };
  const usedOrExpired = { [Op.or]: [{ usedAt: { [Op.lt]: before } }, { expiresAt: { [Op.lt]: before } }] };

  const jobs = await JobExecution.destroy({ where: { createdAt: { [Op.lt]: before } } });
  const events = await NotificationOutbox.destroy({ where: { dispatchedAt: { [Op.lt]: before } } });
  const sessions = await AuthSession.destroy({ where: ended });
  const links =
    (await EmailVerificationToken.destroy({ where: usedOrExpired })) +
    (await PasswordResetToken.destroy({ where: usedOrExpired }));
  // Email-log rows first: they point at the notification.
  const notifications = await sequelize.transaction(async (transaction) => {
    const old = await Notification.findAll({
      where: { readAt: { [Op.lt]: readBefore } },
      attributes: ['id'],
      transaction,
    });
    const ids = old.map((n) => n.id);
    if (ids.length === 0) return 0;
    await NotificationDelivery.destroy({ where: { notificationId: ids }, transaction });
    return Notification.destroy({ where: { id: ids }, transaction });
  });
  const files = await purgeRemovedFiles(before);
  return { jobs, events, sessions, links, notifications, files };
}

/**
 * Deletes from disk the files of attachments removed before `before` (D-110). Deleting a file that is already gone
 * does nothing, so running this every day is safe. The rows stay, so the history still shows the file names.
 */
async function purgeRemovedFiles(before) {
  let files = 0;
  for (const Model of [TaskAttachment, DailyReportAttachment]) {
    const rows = await Model.findAll({ where: { deletedAt: { [Op.lt]: before } }, attributes: ['storageKey'] });
    for (const row of rows) {
      await removeFile(row.storageKey);
      files += 1;
    }
  }
  return files;
}
