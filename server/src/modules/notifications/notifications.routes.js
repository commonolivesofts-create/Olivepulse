import { Router } from 'express';
import { Op } from 'sequelize';
import { z } from 'zod';
import {
  sequelize,
  JobExecution,
  Notification,
  NotificationOutbox,
  NotificationRule,
} from '../../database/models/index.js';
import { EVENT_CODES } from '../../database/models/notifications.js';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { recordAudit } from '../../services/audit.service.js';
import { notificationLink } from '../../services/notifications.service.js';
import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';

const id = z.coerce.number().int().positive();
const listSchema = {
  query: z.object({
    unread: z.stringbool().optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  }),
};
const minutes = z.coerce
  .number()
  .int()
  .min(5, 'Use at least 5 minutes.')
  .max(20160, 'Use at most 14 days (20160 minutes).');
const ruleSchema = {
  params: z.object({ eventCode: z.enum(EVENT_CODES) }),
  body: z
    .object({
      enabled: z.boolean(),
      leadMinutes: minutes,
      escalationMinutes: minutes,
      notifyManager: z.boolean(),
    })
    .partial()
    .strict(),
};

const present = (n) => ({
  id: Number(n.id),
  eventCode: n.eventCode,
  title: n.title,
  body: n.body,
  link: notificationLink(n.entityType, n.entityId),
  readAt: n.readAt,
  createdAt: n.createdAt,
});

const presentRule = (rule) => ({
  eventCode: rule.eventCode,
  enabled: Boolean(rule.enabled),
  leadMinutes: rule.leadMinutes,
  escalationMinutes: rule.escalationMinutes,
  notifyManager: Boolean(rule.channelConfigJson?.notifyManager),
});

/** /notifications (Stage 4C): your inbox, the reminder rules (Admin) and the worker status. */
export function createNotificationsRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const mine = (req) => ({ recipientUserId: req.auth.user.id });

  router.get(
    '/notifications/mine',
    requirePermission('notifications.view_own'),
    validate(listSchema),
    async (req, res) => {
      const { unread, page, limit } = v(req).query;
      const where = { ...mine(req), ...(unread ? { readAt: null } : {}) };
      const { rows, count } = await Notification.findAndCountAll({
        where,
        order: [
          ['createdAt', 'DESC'],
          ['id', 'DESC'],
        ],
        limit,
        offset: (page - 1) * limit,
      });
      sendSuccess(res, { data: rows.map(present), meta: { page, limit, total: count } });
    },
  );

  router.get('/notifications/unread-count', requirePermission('notifications.view_own'), async (req, res) => {
    sendSuccess(res, { data: { unread: await Notification.count({ where: { ...mine(req), readAt: null } }) } });
  });

  router.patch(
    '/notifications/:id/read',
    requirePermission('notifications.view_own'),
    validate({ params: z.object({ id }) }),
    async (req, res) => {
      // Only your own notifications: someone else's id is "not found".
      const notification = await Notification.findOne({ where: { id: v(req).params.id, ...mine(req) } });
      if (!notification) throw new AppError(404, 'NOT_FOUND', 'Notification not found.');
      if (!notification.readAt) await notification.update({ readAt: new Date() });
      sendSuccess(res, { data: present(notification) });
    },
  );

  router.post('/notifications/read-all', requirePermission('notifications.view_own'), async (req, res) => {
    const [count] = await Notification.update({ readAt: new Date() }, { where: { ...mine(req), readAt: null } });
    sendSuccess(res, { data: { marked: count }, message: count ? 'All marked as read.' : 'Nothing new.' });
  });

  // ---------- Reminder rules (Admin) ----------
  router.get('/notifications/settings/rules', requirePermission('notifications.configure_rules'), async (req, res) => {
    const rules = await NotificationRule.findAll();
    const byCode = new Map(rules.map((r) => [r.eventCode, r]));
    sendSuccess(res, {
      data: EVENT_CODES.filter((code) => byCode.has(code)).map((code) => presentRule(byCode.get(code))),
    });
  });

  router.patch(
    '/notifications/settings/rules/:eventCode',
    requirePermission('notifications.configure_rules'),
    validate(ruleSchema),
    async (req, res) => {
      const { params, body } = v(req);
      const rule = await NotificationRule.findOne({ where: { eventCode: params.eventCode } });
      if (!rule) throw new AppError(404, 'NOT_FOUND', 'Rule not found.');
      const before = presentRule(rule);
      const changes = {};
      if (body.enabled !== undefined) changes.enabled = body.enabled;
      if (body.leadMinutes !== undefined) changes.leadMinutes = body.leadMinutes;
      if (body.escalationMinutes !== undefined) changes.escalationMinutes = body.escalationMinutes;
      if (body.notifyManager !== undefined) {
        changes.channelConfigJson = { ...(rule.channelConfigJson ?? {}), notifyManager: body.notifyManager };
      }
      await sequelize.transaction(async (transaction) => {
        await rule.update(changes, { transaction });
        const after = presentRule(rule);
        const changed = Object.keys(after).filter((key) => after[key] !== before[key]);
        if (changed.length) {
          await recordAudit(
            {
              actorUserId: req.auth.user.id,
              requestId: req.id,
              action: 'NOTIFICATION_RULE_CHANGED',
              resourceType: 'setting',
              resourceId: 'notification_rules',
              // The rule name only in the new value, so the history shows it once.
              oldValue: Object.fromEntries(changed.map((k) => [k, before[k]])),
              newValue: { rule: params.eventCode, ...Object.fromEntries(changed.map((k) => [k, after[k]])) },
            },
            transaction,
          );
        }
      });
      sendSuccess(res, { data: presentRule(rule), message: 'Rule saved.' });
    },
  );

  // ---------- Is the worker running? (System status page) ----------
  router.get('/admin/worker-status', requirePermission('system.view_status'), async (req, res) => {
    const [lastRun, pending, oldest] = await Promise.all([
      JobExecution.findOne({ where: { jobCode: 'REMINDERS' }, order: [['createdAt', 'DESC']] }),
      NotificationOutbox.count({ where: { dispatchedAt: null } }),
      NotificationOutbox.findOne({
        where: { dispatchedAt: null },
        order: [['createdAt', 'ASC']],
        attributes: ['createdAt'],
      }),
    ]);
    const lastAt = lastRun?.finishedAt ?? lastRun?.startedAt ?? null;
    // Reminders run every 5 minutes, so 15 minutes of silence means the worker is probably not running.
    const healthy = Boolean(lastAt) && Date.now() - new Date(lastAt).getTime() < 15 * 60000;
    const failedRecently = await JobExecution.count({
      where: { status: 'FAILED', createdAt: { [Op.gte]: new Date(Date.now() - 86400000) } },
    });
    sendSuccess(res, {
      data: {
        healthy,
        lastRun: lastRun
          ? { at: lastAt, status: lastRun.status, detail: lastRun.detailJson, key: lastRun.logicalKey }
          : null,
        pendingEvents: pending,
        oldestPendingAt: oldest?.createdAt ?? null,
        failedLast24h: failedRecently,
      },
    });
  });

  return router;
}
