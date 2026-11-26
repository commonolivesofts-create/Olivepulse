/**
 * OlivePulse background worker — a separate program from the API (npm run worker).
 *
 * Every WORKER_INTERVAL_SECONDS it:
 *   1. sends queued events from the outbox as in-app notifications (task assigned, completed, …);
 *   2a. once per 5-minute slot, auto-fills daily reports from tasks and auto-submits them at the cutoff (D-142);
 *   2. once per 5-minute slot, checks reminders (due soon, overdue, missing daily updates, escalation);
 *   3. sends emails for new notifications (with retries), and warns Admins in the app when email keeps failing;
 *   4. once per 5-minute slot, saves the result of finished days for every employee (compliance freeze, R-21);
 *   5. once per day, removes old job records.
 * It never needs a browser to be open (NOT-001). Several workers can run at once without duplicates.
 *
 * Options:
 *   --once                     do one round now and stop (handy for testing)
 *   --now 2026-10-16T19:30     pretend it is that time (local time of this computer, or add Z for UTC).
 *                              Development only; refused when NODE_ENV=production.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './config/env.js';
import { sequelize } from './database/index.js';
import { alertAdminsIfEmailFailing, sendPendingEmails } from './jobs/emailSender.js';
import { dispatchOutbox } from './jobs/outboxDispatcher.js';
import { freezeFinishedDays } from './modules/dailyReports/freeze.service.js';
import { runReminders } from './jobs/reminders.js';
import { runAutoReports } from './jobs/autoReports.js';
import { housekeeping, runOnce, slotStart } from './jobs/scheduler.js';
import { runNightlyAttendance } from './modules/hrms/attendanceMonths.service.js';
import { runAutoCredits } from './modules/leave/leaveCredits.service.js';
import { applyDueChanges } from './modules/org/hrProfile.service.js';
import { remindPending } from './modules/requests/hrRequests.service.js';
import { remindExpiringDocuments } from './modules/org/employeeDocuments.service.js';
import { runChecks as runAlertChecks } from './modules/alerts/alerts.service.js';
import { logger } from './utils/logger.js';

const REMINDER_SLOT_MINUTES = 5;

function readOptions(argv) {
  const once = argv.includes('--once');
  const at = argv.indexOf('--now');
  if (at === -1) return { once, pretendNow: null };
  if (env.nodeEnv === 'production') throw new Error('--now is for testing only and cannot be used in production.');
  const pretendNow = new Date(argv[at + 1]);
  if (Number.isNaN(pretendNow.getTime()))
    throw new Error('Use --now with a date and time, e.g. --now 2026-10-16T19:30');
  return { once, pretendNow };
}

/** One round of work. `manual` runs the reminders even if this slot was already done (worker:once). */
export async function tick({ now = new Date(), manual = false } = {}) {
  const sent = await dispatchOutbox({ now: new Date() });
  const slot = slotStart(now, REMINDER_SLOT_MINUTES);
  // Auto-fill and auto-submit first, so a report is submitted at the cutoff before the day can count as Missing.
  const autoKey = manual ? `AUTO_REPORTS:manual:${new Date().toISOString()}` : `AUTO_REPORTS:${slot.toISOString()}`;
  const autoReports = await runOnce('AUTO_REPORTS', autoKey, manual ? now : slot, () => runAutoReports({ now }));
  const key = manual ? `REMINDERS:manual:${new Date().toISOString()}` : `REMINDERS:${slot.toISOString()}`;
  const reminders = await runOnce('REMINDERS', key, manual ? now : slot, () => runReminders({ now }));
  // Finished days are saved after the reminders, so "missing" reminders still see the day first.
  const freezeKey = manual
    ? `COMPLIANCE_FREEZE:manual:${new Date().toISOString()}`
    : `COMPLIANCE_FREEZE:${slot.toISOString()}`;
  const frozen = await runOnce('COMPLIANCE_FREEZE', freezeKey, manual ? now : slot, () => freezeFinishedDays({ now }));
  const day = now.toISOString().slice(0, 10);
  await runOnce('HOUSEKEEPING', `HOUSEKEEPING:${day}`, new Date(`${day}T00:00:00Z`), () => housekeeping(now));
  // HRMS: once a day, the finished days of attendance (only when switched on; row 99).
  const attendance = await runOnce('ATTENDANCE_DAILY', `ATTENDANCE_DAILY:${day}`, new Date(`${day}T00:00:00Z`), () =>
    runNightlyAttendance({ now, log: logger }),
  );
  // Emails always use the real time (only reminder checks can pretend, with --now).
  const emails = await sendPendingEmails({ now: new Date() });
  await alertAdminsIfEmailFailing({ now: new Date() });
  // HRMS: leave credits and year end, once a day (only when switched on; rows 114, 115).
  const leaveCredits = await runOnce('LEAVE_CREDITS', `LEAVE_CREDITS:${day}`, new Date(`${day}T00:00:00Z`), () =>
    runAutoCredits({ now }),
  );
  // HRMS: employment records that became due — job titles and separations (Stage 11B, decisions 2 and 3).
  const hrChanges = await runOnce(
    'HR_EFFECTIVE_CHANGES',
    `HR_EFFECTIVE_CHANGES:${day}`,
    new Date(`${day}T00:00:00Z`),
    () => applyDueChanges({ log: logger }),
  );
  // Requests: daily reminder of approvals waiting a day or more (Stage 12C, row 128).
  const requestReminders = await runOnce(
    'HR_REQUEST_REMINDERS',
    `HR_REQUEST_REMINDERS:${day}`,
    new Date(`${day}T00:00:00Z`),
    () => remindPending({ now }),
  );
  // Documents: expiring reminders to HR and the person (Stage 13A, row 36).
  const documentReminders = await runOnce(
    'DOCUMENT_EXPIRY_REMINDERS',
    `DOCUMENT_EXPIRY_REMINDERS:${day}`,
    new Date(`${day}T00:00:00Z`),
    () => remindExpiringDocuments({ now }),
  );
  // Operational alerts (Stage 13B, row 191): every 15 minutes.
  const alertSlot = slotStart(now, 15);
  const alerts = await runOnce(
    'OPERATIONAL_ALERTS',
    `OPERATIONAL_ALERTS:${alertSlot.toISOString()}`,
    manual ? now : alertSlot,
    () => runAlertChecks({ now }),
  );
  return {
    alerts,
    sent,
    autoReports,
    reminders,
    frozen,
    emails,
    attendance,
    leaveCredits,
    hrChanges,
    requestReminders,
    documentReminders,
  };
}

async function main() {
  const { once, pretendNow } = readOptions(process.argv.slice(2));
  await sequelize.authenticate();
  logger.info(`OlivePulse worker started (database "${env.db.name}", every ${env.worker.intervalSeconds} s)`);
  if (pretendNow) logger.warn(`Pretending the time is ${pretendNow.toISOString()} for reminders (test mode)`);

  if (once) {
    const result = await tick({ now: pretendNow ?? new Date(), manual: true });
    logger.info({ result }, 'One round done');
    await sequelize.close();
    return;
  }

  let busy = false;
  const round = async () => {
    if (busy) return; // a slow round is never overlapped by the next one
    busy = true;
    try {
      const result = await tick({ now: pretendNow ?? new Date() });
      const emailed = result.emails.sent || result.emails.failed;
      if (
        result.sent.events ||
        emailed ||
        result.frozen.detail?.saved ||
        result.autoReports.detail?.filled ||
        result.autoReports.detail?.submitted ||
        (result.reminders.detail && Object.values(result.reminders.detail).some(Boolean))
      ) {
        logger.info({ result }, 'Worker round');
      }
    } catch (err) {
      logger.error({ err }, 'Worker round failed; trying again next time');
    } finally {
      busy = false;
    }
  };
  await round();
  const timer = setInterval(round, env.worker.intervalSeconds * 1000);

  const stop = async (signal) => {
    logger.info(`${signal} received, worker stopping`);
    clearInterval(timer);
    await sequelize.close();
    process.exit(0);
  };
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));
}

// Run only when started as a program (tests import tick() instead).
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((err) => {
    logger.fatal({ err: err.message }, 'Worker could not start');
    process.exit(1);
  });
}
