import { readdir, stat, statfs } from 'node:fs/promises';
import path from 'node:path';
import tls from 'node:tls';
import { Op } from 'sequelize';
import { env } from '../config/env.js';
import { DailyReportAttachment, Employee, JobExecution, Role, TaskAttachment, User } from '../database/models/index.js';
import { emailLooksBroken } from '../jobs/emailSender.js';
import { currentTransport, sendMail } from './mail/mail.service.js';
import { serverAlertEmail } from './mail/templates.js';

/**
 * The server monitor (Stage 5E, npm run monitor), run every 5 minutes by olivepulse-monitor.timer. Each check
 * answers { key, label, ok, message }. A problem is emailed to every active Admin through the app's own email
 * settings (Administration → Email) — once when it starts, again every 6 hours while it lasts, and once more
 * when it is fixed. What was already reported is remembered in a small state file between runs.
 *
 * It cannot email when the database is down (the email settings are stored there) or when email itself is
 * broken; the problem is then only written to the server log (journalctl -u olivepulse-monitor) — and for email
 * the worker also shows an alert inside the app.
 */
export const MONITOR = Object.freeze({
  diskWarnPercent: 80,
  diskMinFreeBytes: 10 * 1024 ** 3, // 10 GB, whatever the percentage
  backupRoomFactor: 2, // free space must stay at least twice the files + database (D-111)
  certificateWarnDays: 14,
  backupMaxAgeHours: 26,
  workerSilentMinutes: 15,
  remindEveryMs: 6 * 3600000,
  timeoutMs: 10000,
});

const HOUR = 3600000;
const ok = (key, label, message = 'OK') => ({ key, label, ok: true, message });
const problem = (key, label, message) => ({ key, label, ok: false, message });

/** The API answers /ready (database included). A restart takes a few seconds, so 2 failed runs in a row count. */
export async function checkReady(key, label, url, { timeoutMs = MONITOR.timeoutMs } = {}) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    const body = await res.json().catch(() => null);
    if (res.ok && body?.data?.status === 'ready') return ok(key, label);
    return problem(key, label, `${url} answered ${res.status}${body?.error?.code ? ` (${body.error.code})` : ''}`);
  } catch (err) {
    return problem(key, label, `${url} did not answer (${err.cause?.code ?? err.name})`);
  }
}

/** The worker records a run every 5 minutes; 15 quiet minutes means it has stopped (as on the System status page). */
export async function checkWorker({ now = new Date() } = {}) {
  const label = 'Background worker';
  const last = await JobExecution.findOne({ where: { jobCode: 'REMINDERS' }, order: [['createdAt', 'DESC']] });
  const lastAt = last?.finishedAt ?? last?.startedAt ?? null;
  if (!lastAt) return problem('worker', label, 'has never run');
  const minutes = Math.floor((now.getTime() - new Date(lastAt).getTime()) / 60000);
  if (minutes >= MONITOR.workerSilentMinutes) return problem('worker', label, `last run ${minutes} minutes ago`);
  const failed = await JobExecution.count({
    where: { status: 'FAILED', createdAt: { [Op.gte]: new Date(now.getTime() - HOUR) } },
  });
  if (failed > 0) return problem('worker', label, `${failed} job run(s) failed in the last hour`);
  return ok('worker', label);
}

/** Email works: real sending is set up, and the last 3 attempts did not all fail. */
export async function checkEmail() {
  const label = 'Email';
  if (env.nodeEnv === 'production' && (await currentTransport()).kind === 'file') {
    return problem('email', label, 'real emails are off — set them up in Administration → Email');
  }
  if (await emailLooksBroken()) return problem('email', label, 'the last 3 emails could not be sent');
  return ok('email', label);
}

/** Disk use of the file system that holds `dir`, like `df`. */
const GB = 1024 ** 3;
const gb = (bytes) => `${(bytes / GB).toFixed(1)} GB`;

/** Free bytes for normal users on the file system that holds `dir`. */
const freeBytes = (stats) => stats.bavail * stats.bsize;

/** Disk use of the file system that holds `dir`, like `df`: a problem from 80% full or under 10 GB free. */
export async function checkDisk(dir = '/', { readStats = statfs } = {}) {
  const label = 'Disk space';
  const s = await readStats(dir);
  const used = s.blocks - s.bfree;
  const percent = Math.round((used / (used + s.bavail)) * 100);
  const free = freeBytes(s);
  if (percent >= MONITOR.diskWarnPercent) return problem('disk', label, `${percent}% full, ${gb(free)} free`);
  if (free < MONITOR.diskMinFreeBytes) return problem('disk', label, `only ${gb(free)} free (${percent}% used)`);
  return ok('disk', label, `${percent}% used, ${gb(free)} free`);
}

/**
 * Room for the next backups (D-111): each nightly backup copies the attached files and the database, so free space
 * must stay at least twice their size. The files' size comes from the database (files removed less than 30 days ago
 * are still on disk), the database's from its newest backup.
 */
export async function checkBackupRoom(backupDir, { readStats = statfs } = {}) {
  const label = 'Room for backups';
  const since = new Date(Date.now() - 30 * 24 * 3600000);
  const onDisk = { [Op.or]: [{ deletedAt: null }, { deletedAt: { [Op.gte]: since } }] };
  const [taskBytes, reportBytes, s] = await Promise.all([
    TaskAttachment.sum('byteSize', { where: onDisk }),
    DailyReportAttachment.sum('byteSize', { where: onDisk }),
    readStats(backupDir),
  ]);
  const names = (await readdir(backupDir)).filter((n) => /^olivepulse_prod-.*\.sql\.gz$/.test(n));
  const sizes = await Promise.all(names.map(async (n) => stat(path.join(backupDir, n))));
  const newest = sizes.sort((a, b) => b.mtimeMs - a.mtimeMs)[0]?.size ?? 0;
  const perBackup = Number(taskBytes ?? 0) + Number(reportBytes ?? 0) + newest;
  const need = perBackup * MONITOR.backupRoomFactor;
  const free = freeBytes(s);
  if (free < need) {
    return problem(
      'backupRoom',
      label,
      `${gb(free)} free, but each backup needs about ${gb(perBackup)} (files and database)`,
    );
  }
  return ok('backupRoom', label, `each backup about ${gb(perBackup)}, ${gb(free)} free`);
}

/** When the HTTPS certificate of `host` ends. */
export function certificateExpiry(host, { port = 443, timeoutMs = MONITOR.timeoutMs } = {}) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, servername: host, timeout: timeoutMs }, () => {
      const cert = socket.getPeerCertificate();
      socket.end();
      if (!cert?.valid_to) reject(new Error('no certificate'));
      else resolve(new Date(cert.valid_to));
    });
    socket.on('timeout', () => socket.destroy(new Error('timeout')));
    socket.on('error', reject);
  });
}

/** Let's Encrypt renews 30 days before the end; under 14 days left means renewal is failing. */
export async function checkCertificate(host, { now = new Date(), readExpiry = certificateExpiry } = {}) {
  const label = 'HTTPS certificate';
  try {
    const days = Math.floor(((await readExpiry(host)).getTime() - now.getTime()) / (24 * HOUR));
    if (days < MONITOR.certificateWarnDays) return problem('certificate', label, `ends in ${days} days`);
    return ok('certificate', label, `${days} days left`);
  } catch (err) {
    return problem('certificate', label, `could not be read (${err.code ?? err.message})`);
  }
}

/** A database backup newer than 26 hours exists (the nightly one runs at 02:45). */
export async function checkBackup(dir, { now = new Date() } = {}) {
  const label = 'Database backup';
  const names = (await readdir(dir)).filter((n) => /^olivepulse_prod-.*\.sql\.gz$/.test(n));
  const times = await Promise.all(names.map(async (n) => (await stat(path.join(dir, n))).mtimeMs));
  if (times.length === 0) return problem('backup', label, `no backup in ${dir}`);
  const hours = Math.floor((now.getTime() - Math.max(...times)) / HOUR);
  if (hours >= MONITOR.backupMaxAgeHours) return problem('backup', label, `the newest backup is ${hours} hours old`);
  return ok('backup', label);
}

/** Runs every check; a check that crashes (e.g. the database is down) counts as a problem, not a crash. */
export async function runChecks({ backupDir, now = new Date() } = {}) {
  const site = env.appUrl.startsWith('https://') ? env.appUrl : null;
  const local = `http://${env.host ?? '127.0.0.1'}:${env.port}/api/v1/ready`;
  const checks = [
    ['api', 'API', () => checkReady('api', 'API', local)],
    ...(site ? [['site', 'Website', () => checkReady('site', 'Website', `${site}/api/v1/ready`)]] : []),
    ['worker', 'Background worker', () => checkWorker({ now })],
    ['email', 'Email', () => checkEmail()],
    ['disk', 'Disk space', () => checkDisk('/')],
    ...(site ? [['certificate', 'HTTPS certificate', () => checkCertificate(new URL(site).hostname, { now })]] : []),
    ...(backupDir ? [['backup', 'Database backup', () => checkBackup(backupDir, { now })]] : []),
    ...(backupDir ? [['backupRoom', 'Room for backups', () => checkBackupRoom(backupDir)]] : []),
  ];
  return Promise.all(
    checks.map(async ([key, label, run]) => {
      try {
        return await run();
      } catch (err) {
        return problem(key, label, `could not be checked (${err.original?.code ?? err.code ?? err.message})`);
      }
    }),
  );
}

/** Website and API problems count after 2 runs in a row (10 minutes), so a restart during an update is not reported. */
const CONFIRM_AFTER = { api: 2, site: 2 };

/**
 * Decides what to email, from the last state and this run's results. Pure, for tests.
 * @returns {{ state: object, problems: object[], recovered: object[], send: boolean }}
 */
export function decideAlerts(previous, results, now = new Date()) {
  const state = {};
  const problems = [];
  const recovered = [];
  let send = false;
  for (const r of results) {
    const before = previous?.[r.key] ?? { failures: 0, alertedAt: null };
    if (r.ok) {
      if (before.alertedAt) {
        recovered.push(r);
        send = true;
      }
      state[r.key] = { failures: 0, alertedAt: null };
      continue;
    }
    const failures = before.failures + 1;
    const confirmed = failures >= (CONFIRM_AFTER[r.key] ?? 1);
    let alertedAt = before.alertedAt;
    if (confirmed) {
      problems.push(r);
      if (!alertedAt || now.getTime() - new Date(alertedAt).getTime() >= MONITOR.remindEveryMs) {
        alertedAt = now.toISOString();
        send = true;
      }
    }
    state[r.key] = { failures, alertedAt };
  }
  return { state, problems, recovered, send };
}

/** Emails each active Admin (one email per person). Returns how many were sent. */
export async function emailAdmins({ problems, recovered }) {
  const admins = await User.findAll({
    where: { status: 'ACTIVE' },
    include: [
      { model: Role, as: 'roles', where: { code: 'ADMIN' }, attributes: [] },
      { model: Employee, as: 'employee', attributes: ['firstName'] },
    ],
  });
  const line = (r) => `${r.label}: ${r.message}`;
  for (const admin of admins) {
    await sendMail({
      to: admin.email,
      ...serverAlertEmail({
        firstName: admin.employee?.firstName ?? 'Admin',
        problems: problems.map(line),
        recovered: recovered.map((r) => r.label),
        url: `${env.appUrl}/system/status`,
      }),
    });
  }
  return admins.length;
}
