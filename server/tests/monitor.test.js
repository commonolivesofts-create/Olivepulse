import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  JobExecution,
  NotificationDelivery,
  Notification,
  Task,
  TaskAttachment,
} from '../src/database/models/index.js';
import {
  MONITOR,
  checkBackup,
  checkBackupRoom,
  checkCertificate,
  checkDisk,
  checkEmail,
  checkReady,
  checkWorker,
  decideAlerts,
  emailAdmins,
} from '../src/services/monitor.service.js';
import { buildApp, createPerson, resetData, sentMail } from './helpers.js';

/** Stage 5E server monitor (npm run monitor). */
const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const at = (ms) => new Date(Date.parse('2026-10-20T10:00:00Z') + ms);
const bad = (key, message = 'broken') => ({ key, label: key.toUpperCase(), ok: false, message });
const good = (key) => ({ key, label: key.toUpperCase(), ok: true, message: 'OK' });

beforeEach(async () => {
  await resetData();
});

describe('decideAlerts', () => {
  it('reports a disk problem at once, then not again until 6 hours later, then once when it is fixed', () => {
    let run = decideAlerts({}, [bad('disk')], at(0));
    expect(run.send).toBe(true);
    expect(run.problems.map((p) => p.key)).toEqual(['disk']);

    run = decideAlerts(run.state, [bad('disk')], at(5 * MINUTE));
    expect(run.send).toBe(false);
    expect(run.problems).toHaveLength(1); // still listed if another problem triggers an email

    run = decideAlerts(run.state, [bad('disk')], at(6 * HOUR));
    expect(run.send).toBe(true); // the 6-hour reminder

    run = decideAlerts(run.state, [good('disk')], at(6 * HOUR + 5 * MINUTE));
    expect(run.send).toBe(true);
    expect(run.recovered.map((r) => r.key)).toEqual(['disk']);
    expect(run.problems).toEqual([]);

    run = decideAlerts(run.state, [good('disk')], at(6 * HOUR + 10 * MINUTE));
    expect(run.send).toBe(false);
  });

  it('waits for 2 failed runs in a row before reporting the API or website (a restart is not reported)', () => {
    let run = decideAlerts({}, [bad('api')], at(0));
    expect(run.send).toBe(false);
    expect(run.problems).toEqual([]);

    run = decideAlerts(run.state, [good('api')], at(5 * MINUTE));
    expect(run.send).toBe(false); // it was never reported, so no "working again" either

    run = decideAlerts(run.state, [bad('api')], at(10 * MINUTE));
    run = decideAlerts(run.state, [bad('api')], at(15 * MINUTE));
    expect(run.send).toBe(true);
    expect(run.problems.map((p) => p.key)).toEqual(['api']);
  });
});

describe('checks', () => {
  it('checkReady: OK for a ready API, a problem for an error answer or no answer', async () => {
    const app = buildApp();
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address();
    try {
      expect((await checkReady('api', 'API', `http://127.0.0.1:${port}/api/v1/ready`)).ok).toBe(true);
      const missing = await checkReady('api', 'API', `http://127.0.0.1:${port}/api/v1/nothing-here`);
      expect(missing).toMatchObject({ ok: false, message: expect.stringContaining('answered 404') });
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
    const closed = await checkReady('api', 'API', `http://127.0.0.1:${port}/api/v1/ready`, { timeoutMs: 2000 });
    expect(closed).toMatchObject({ ok: false, message: expect.stringContaining('did not answer') });
  });

  it('checkWorker: OK after a recent run; a problem after 15 quiet minutes or a failed job', async () => {
    const now = new Date();
    expect((await checkWorker({ now })).message).toBe('has never run');

    const run = await JobExecution.create({
      jobCode: 'REMINDERS',
      logicalKey: 'REMINDERS:test',
      scheduledFor: now,
      startedAt: new Date(now.getTime() - 2 * MINUTE),
      finishedAt: new Date(now.getTime() - 2 * MINUTE),
      status: 'SUCCEEDED',
    });
    expect((await checkWorker({ now })).ok).toBe(true);
    expect((await checkWorker({ now: new Date(now.getTime() + 20 * MINUTE) })).message).toMatch(
      /last run 2\d minutes ago/,
    );

    await JobExecution.create({
      jobCode: 'COMPLIANCE_FREEZE',
      logicalKey: 'COMPLIANCE_FREEZE:test',
      scheduledFor: now,
      startedAt: now,
      finishedAt: now,
      status: 'FAILED',
    });
    expect((await checkWorker({ now })).message).toBe('1 job run(s) failed in the last hour');
    expect(run.id).toBeTruthy();
  });

  it('checkEmail: a problem when the last 3 attempts all failed', async () => {
    expect((await checkEmail()).ok).toBe(true);
    const person = await createPerson();
    for (let i = 0; i < 3; i += 1) {
      const n = await Notification.create({
        recipientUserId: person.user.id,
        eventCode: 'TASK_ASSIGNED',
        entityType: 'task',
        entityId: String(i),
        title: 'A task',
        body: 'Body',
        idempotencyKey: `monitor-${i}`,
      });
      await NotificationDelivery.create({ notificationId: n.id, channel: 'EMAIL', attemptNo: 1, status: 'FAILED' });
    }
    expect(await checkEmail()).toMatchObject({ ok: false, message: 'the last 3 emails could not be sent' });
  });

  it('checkDisk: a problem from 80% full, or under 10 GB free', async () => {
    // A 96 GB disk in 4 KB blocks, like the VPS.
    const total = (96 * 1024 ** 3) / 4096;
    const disk = (usedPercent) => async () => {
      const free = Math.round(total * (1 - usedPercent / 100));
      return { blocks: total, bfree: free, bavail: free, bsize: 4096 };
    };
    expect(await checkDisk('/', { readStats: disk(42) })).toMatchObject({
      ok: true,
      message: '42% used, 55.7 GB free',
    });
    expect(await checkDisk('/', { readStats: disk(85) })).toMatchObject({
      ok: false,
      message: '85% full, 14.4 GB free',
    });
    const small = async () => ({ blocks: 2621440, bfree: 1835008, bavail: 1835008, bsize: 4096 }); // 10 GB disk, 7 free
    expect(await checkDisk('/', { readStats: small })).toMatchObject({
      ok: false,
      message: 'only 7.0 GB free (30% used)',
    });
  });

  it('checkBackupRoom: free space must stay twice the attached files and the database', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'olivepulse-room-'));
    try {
      await writeFile(path.join(dir, 'olivepulse_prod-20261020-024500-daily.sql.gz'), Buffer.alloc(1000));
      const admin = await createPerson({ role: 'ADMIN' });
      const task = await Task.create({
        taskNo: 'TSK-ROOM',
        title: 'A task',
        creatorUserId: admin.user.id,
        assigneeEmployeeId: admin.employee.id,
      });
      const file = (byteSize, deletedAt = null) =>
        TaskAttachment.create({
          taskId: task.id,
          uploadedByUserId: admin.user.id,
          storageKey: `${'a'.repeat(31)}${byteSize % 10}`,
          originalName: 'x.pdf',
          mimeType: 'application/pdf',
          byteSize,
          checksum: 'f'.repeat(64),
          deletedAt,
        });
      await file(2 * 1024 ** 3); // 2 GB of files
      await file(5, new Date(Date.now() - 40 * 24 * 3600000)); // removed long ago: no longer on disk
      const free = (bytes) => async () => ({ blocks: 1, bfree: 1, bavail: bytes / 4096, bsize: 4096 });
      expect((await checkBackupRoom(dir, { readStats: free(10 * 1024 ** 3) })).ok).toBe(true);
      expect(await checkBackupRoom(dir, { readStats: free(3 * 1024 ** 3) })).toMatchObject({
        ok: false,
        message: '3.0 GB free, but each backup needs about 2.0 GB (files and database)',
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('checkCertificate: a problem under 14 days left or when it cannot be read', async () => {
    const now = at(0);
    const ends = (days) => async () => new Date(now.getTime() + days * 24 * HOUR);
    expect((await checkCertificate('example.test', { now, readExpiry: ends(60) })).ok).toBe(true);
    expect(await checkCertificate('example.test', { now, readExpiry: ends(10) })).toMatchObject({
      ok: false,
      message: 'ends in 10 days',
    });
    const broken = async () => {
      throw Object.assign(new Error('x'), { code: 'ECONNREFUSED' });
    };
    expect((await checkCertificate('example.test', { now, readExpiry: broken })).message).toContain('ECONNREFUSED');
  });

  describe('checkBackup', () => {
    let dir;
    beforeEach(async () => {
      dir = await mkdtemp(path.join(tmpdir(), 'olivepulse-monitor-'));
    });
    afterEach(async () => {
      await rm(dir, { recursive: true, force: true });
    });

    it('OK with a backup from today; a problem with none, or only old ones', async () => {
      expect((await checkBackup(dir)).ok).toBe(false);
      const file = path.join(dir, 'olivepulse_prod-20261020-024500-daily.sql.gz');
      await writeFile(file, 'x');
      await writeFile(path.join(dir, 'unrelated.txt'), 'x');
      expect((await checkBackup(dir)).ok).toBe(true);
      const old = new Date(Date.now() - (MONITOR.backupMaxAgeHours + 3) * HOUR);
      await utimes(file, old, old);
      expect((await checkBackup(dir)).message).toMatch(/the newest backup is 2\d hours old/);
    });
  });
});

describe('emailAdmins', () => {
  it('sends one email to each active Admin only, with no personal data in the subject', async () => {
    const admin = await createPerson({ role: 'ADMIN' });
    await createPerson({ role: 'ADMIN', userStatus: 'DISABLED' });
    await createPerson({ role: 'EMPLOYEE' });

    const sent = await emailAdmins({ problems: [bad('disk', '91% full')], recovered: [good('api')] });

    expect(sent).toBe(1);
    expect(sentMail).toHaveLength(1);
    expect(sentMail[0]).toMatchObject({ to: admin.user.email, subject: 'OlivePulse server alert' });
    expect(sentMail[0].text).toContain('DISK: 91% full');
    expect(sentMail[0].text).toContain('Working again');
    expect(sentMail[0].text).toContain('/system/status');
  });
});
