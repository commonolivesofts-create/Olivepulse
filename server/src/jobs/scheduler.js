import { Op, UniqueConstraintError } from 'sequelize';
import { JobExecution, NotificationOutbox } from '../database/models/index.js';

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

/** Removes job records and sent outbox events older than 30 days (notifications themselves are kept). */
export async function housekeeping(now = new Date()) {
  const before = new Date(now.getTime() - KEEP_DAYS * 86400000);
  const jobs = await JobExecution.destroy({ where: { createdAt: { [Op.lt]: before } } });
  const events = await NotificationOutbox.destroy({ where: { dispatchedAt: { [Op.lt]: before } } });
  return { jobs, events };
}
