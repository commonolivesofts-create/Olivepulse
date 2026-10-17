import { beforeEach, describe, expect, it } from 'vitest';
import {
  AuditLog,
  AuthSession,
  EmailVerificationToken,
  Notification,
  NotificationDelivery,
  PasswordResetToken,
} from '../src/database/models/index.js';
import { housekeeping } from '../src/jobs/scheduler.js';
import { buildApp, createPerson, resetData, signIn } from './helpers.js';

/** 5D-3 retention rules (D-92), run by the worker's daily housekeeping. */
const app = buildApp();
const DAY = 86400000;
const ago = (days) => new Date(Date.now() - days * DAY);
let person;

beforeEach(async () => {
  await resetData();
  person = await createPerson({ role: 'EMPLOYEE' });
});

const notification = (extra) =>
  Notification.create({
    recipientUserId: person.user.id,
    eventCode: 'TASK_ASSIGNED',
    entityType: 'task',
    entityId: '1',
    title: 'A task',
    body: 'Body',
    idempotencyKey: `k-${Math.random()}`,
    ...extra,
  });

describe('retention (D-92)', () => {
  it('removes notifications read more than 12 months ago, with their email-log rows, and keeps the rest', async () => {
    const oldRead = await notification({ readAt: ago(400), createdAt: ago(400) });
    await NotificationDelivery.create({ notificationId: oldRead.id, channel: 'EMAIL', attemptNo: 1, status: 'SENT' });
    const oldUnread = await notification({ createdAt: ago(400) });
    const recentRead = await notification({ readAt: ago(30) });

    const result = await housekeeping();
    expect(result.notifications).toBe(1);
    expect(await Notification.findByPk(oldRead.id)).toBeNull();
    expect(await NotificationDelivery.count()).toBe(0);
    expect(await Notification.findByPk(oldUnread.id)).not.toBeNull(); // unread is kept
    expect(await Notification.findByPk(recentRead.id)).not.toBeNull();
  });

  it('removes sessions and links 30 days after they ended, and keeps active ones', async () => {
    await signIn(app, { user: person.user });
    await signIn(app, { user: person.user });
    const [active, old] = await AuthSession.findAll({ order: [['id', 'ASC']] });
    await old.update({ revokedAt: ago(31), revokedReason: 'LOGOUT' });
    const used = await PasswordResetToken.create({
      userId: person.user.id,
      tokenHash: 'a'.repeat(64),
      expiresAt: ago(40),
      usedAt: ago(40),
    });
    const fresh = await EmailVerificationToken.create({
      userId: person.user.id,
      tokenHash: 'b'.repeat(64),
      expiresAt: new Date(Date.now() + DAY),
    });

    const result = await housekeeping();
    expect(result).toMatchObject({ sessions: 1, links: 1 });
    expect(await AuthSession.findByPk(active.id)).not.toBeNull();
    expect(await PasswordResetToken.findByPk(used.id)).toBeNull();
    expect(await EmailVerificationToken.findByPk(fresh.id)).not.toBeNull();
  });

  it('never deletes early when the worker pretends a future time, and never touches the audit log', async () => {
    const readLastWeek = await notification({ readAt: ago(7) });
    await AuditLog.create({ action: 'TEST', resourceType: 'user', createdAt: ago(3000) });
    const result = await housekeeping(new Date(Date.now() + 2 * 365 * DAY));
    expect(result.notifications).toBe(0);
    expect(await Notification.findByPk(readLastWeek.id)).not.toBeNull();
    expect(await AuditLog.count({ where: { action: 'TEST' } })).toBe(1);
  });
});
