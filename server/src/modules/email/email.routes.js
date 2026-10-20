import { Router } from 'express';
import { Op } from 'sequelize';
import { z } from 'zod';
import {
  sequelize,
  AuditLog,
  EmailSettings,
  Employee,
  Notification,
  NotificationDelivery,
  User,
} from '../../database/models/index.js';
import { DELIVERY_STATUSES, TLS_MODES } from '../../database/models/notifications.js';
import { requirePermission } from '../../middleware/authenticate.js';
import { requireRecentAuth } from '../../middleware/requireRecentAuth.js';
import { validate } from '../../middleware/validate.js';
import { recordAudit } from '../../services/audit.service.js';
import { currentTransport, sendMail } from '../../services/mail/mail.service.js';
import { canEncrypt, decryptSecret, encryptSecret } from '../../services/secretBox.js';
import { APP_NAME } from '../../services/emailTemplates.js';
import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';

const settingsSchema = {
  body: z
    .object({
      fromName: z.string().trim().min(1, 'Enter the sender name.').max(100),
      fromAddress: z.email('Enter a valid email address.').max(254),
      host: z
        .string()
        .trim()
        .min(1, 'Enter the SMTP server name.')
        .max(255)
        .regex(/^[A-Za-z0-9.-]+$/, 'Use a server name such as smtp.office365.com.'),
      port: z.coerce.number().int().min(1, 'Use a port from 1 to 65535.').max(65535, 'Use a port from 1 to 65535.'),
      username: z
        .string()
        .trim()
        .max(255)
        .transform((v) => v || null)
        .nullable()
        .optional(),
      // Only sent when the Admin types a new one; empty or missing keeps the stored password (AUTH-004).
      password: z.string().max(500).optional(),
      clearPassword: z.boolean().optional(),
      tlsMode: z.enum(TLS_MODES, { message: 'Choose how the connection is secured.' }),
      active: z.boolean(),
    })
    .strict(),
};
const deliveriesSchema = {
  query: z.object({
    status: z.enum(DELIVERY_STATUSES).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  }),
};

/** The settings for the screen: never the password, only whether one is stored (AUTH-004). */
async function presentSettings() {
  const [settings, transport] = await Promise.all([
    EmailSettings.findOne({ order: [['id', 'ASC']] }),
    currentTransport(),
  ]);
  return {
    settings: settings
      ? {
          fromName: settings.fromName,
          fromAddress: settings.fromAddress,
          host: settings.host,
          port: settings.port,
          username: settings.username,
          tlsMode: settings.tlsMode,
          active: settings.active,
          hasPassword: Boolean(settings.encryptedSecretRef),
          // A password saved with another EMAIL_SECRET_KEY can no longer be read.
          passwordReadable: !settings.encryptedSecretRef || decryptSecret(settings.encryptedSecretRef) !== null,
          updatedAt: settings.updatedAt,
        }
      : null,
    transport: { kind: transport.kind, label: transport.label },
    canStorePassword: canEncrypt(),
  };
}

/** Test emails that really went through a mail server count as sent; "file" (development) and "memory" (tests) do not. */
const REALLY_SENT = (transportKind) => typeof transportKind === 'string' && transportKind.startsWith('smtp');

/**
 * The latest test email from Administration → Email (from the audit log, so no extra table): a real success,
 * a failure, or nothing.
 */
async function latestTestEmail() {
  const rows = await AuditLog.findAll({
    where: { action: ['EMAIL_TEST_SENT', 'EMAIL_TEST_FAILED'] },
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC'],
    ],
    limit: 20,
  });
  const lastOk = rows.find((row) => row.action === 'EMAIL_TEST_SENT' && REALLY_SENT(row.newValueJson?.transport));
  const lastFailed = rows.find((row) => row.action === 'EMAIL_TEST_FAILED');
  return {
    sentAt: lastOk ? lastOk.createdAt : null,
    failure: lastFailed ? { at: lastFailed.createdAt, errorCode: lastFailed.newValueJson?.errorCode ?? 'ERROR' } : null,
  };
}

/** The later of two dates (either may be missing). */
function later(a, b) {
  if (!a) return b;
  if (!b) return a;
  return new Date(a) > new Date(b) ? a : b;
}

/**
 * Email health for System status and the Admin home (NOT-003): the last success and the last failure — of the
 * notification emails (delivery log) and of the test emails from Administration → Email — and the delivery
 * counts of the last 24 hours. "up" when the newest result is a success, "down" when it is a failure, "unknown"
 * when no email has been sent or tried yet.
 */
async function emailHealth() {
  const since = new Date(Date.now() - 86400000);
  const [transport, lastSent, lastFailure, failed24h, gaveUp24h, sent24h, test] = await Promise.all([
    currentTransport(),
    NotificationDelivery.findOne({ where: { status: 'SENT' }, order: [['attemptedAt', 'DESC']] }),
    NotificationDelivery.findOne({ where: { status: ['FAILED', 'GAVE_UP'] }, order: [['attemptedAt', 'DESC']] }),
    NotificationDelivery.count({ where: { status: 'FAILED', attemptedAt: { [Op.gte]: since } } }),
    NotificationDelivery.count({ where: { status: 'GAVE_UP', attemptedAt: { [Op.gte]: since } } }),
    NotificationDelivery.count({ where: { status: 'SENT', attemptedAt: { [Op.gte]: since } } }),
    latestTestEmail(),
  ]);
  const successAt = later(lastSent?.sentAt ?? lastSent?.attemptedAt ?? null, test.sentAt);
  const deliveryFailure = lastFailure ? { at: lastFailure.attemptedAt, errorCode: lastFailure.errorCode } : null;
  let failure = deliveryFailure;
  if (test.failure && (!failure || new Date(test.failure.at) > new Date(failure.at))) failure = test.failure;

  let status = 'unknown';
  if (successAt || failure)
    status = !failure || (successAt && new Date(successAt) > new Date(failure.at)) ? 'up' : 'down';
  return {
    status,
    transport: { kind: transport.kind, label: transport.label },
    lastSentAt: successAt,
    lastFailure: failure,
    sent24h,
    failed24h,
    gaveUp24h,
  };
}

/** Administration → Email (Stage 4D): the SMTP server, test email, health and the delivery log. */
export function createEmailRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const audit = (req, entry, transaction) =>
    recordAudit(
      {
        actorUserId: req.auth.user.id,
        requestId: req.id,
        resourceType: 'setting',
        resourceId: 'email_settings',
        ...entry,
      },
      transaction,
    );

  router.get('/admin/email-settings', requirePermission('email_settings.configure'), async (req, res) => {
    sendSuccess(res, { data: await presentSettings() });
  });

  // Changing where all company email goes (and the password) needs a fresh password confirmation (D-15, AUTH-003).
  router.put(
    '/admin/email-settings',
    requirePermission('email_settings.configure'),
    requireRecentAuth,
    validate(settingsSchema),
    async (req, res) => {
      const { password, clearPassword, ...fields } = v(req).body;
      const current = await EmailSettings.findOne({ order: [['id', 'ASC']] });
      let encryptedSecretRef = current?.encryptedSecretRef ?? null;
      if (clearPassword || !fields.username) encryptedSecretRef = null;
      if (password && fields.username) encryptedSecretRef = encryptSecret(password);
      if (fields.active && fields.username && !encryptedSecretRef) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
          { field: 'password', message: 'Enter the password for this user name.' },
        ]);
      }

      const before = current
        ? {
            fromName: current.fromName,
            fromAddress: current.fromAddress,
            host: current.host,
            port: current.port,
            username: current.username,
            tlsMode: current.tlsMode,
            active: current.active,
          }
        : {};
      const changed = Object.keys(fields).filter((key) => before[key] !== fields[key]);
      const passwordChanged = encryptedSecretRef !== (current?.encryptedSecretRef ?? null);

      await sequelize.transaction(async (transaction) => {
        if (current) await current.update({ ...fields, encryptedSecretRef }, { transaction });
        else await EmailSettings.create({ ...fields, provider: 'SMTP', encryptedSecretRef }, { transaction });
        if (changed.length || passwordChanged) {
          await audit(
            req,
            {
              action: 'EMAIL_SETTINGS_CHANGED',
              oldValue: Object.fromEntries(changed.map((key) => [key, before[key] ?? null])),
              // The password itself is never written anywhere but encrypted in email_settings.
              newValue: {
                ...Object.fromEntries(changed.map((key) => [key, fields[key]])),
                ...(passwordChanged ? { password: encryptedSecretRef ? 'changed' : 'removed' } : {}),
              },
            },
            transaction,
          );
        }
      });
      sendSuccess(res, { data: await presentSettings(), message: 'Email settings saved.' });
    },
  );

  // The test goes to your own address only, so the button cannot be used to send email to others.
  router.post('/admin/email-settings/test', requirePermission('email_settings.configure'), async (req, res) => {
    const to = req.auth.user.email;
    try {
      const { kind } = await sendMail({
        to,
        subject: `${APP_NAME}: test email`,
        text: `This is a test email from ${APP_NAME}.\n\nIf you can read it, email is set up correctly.`,
      });
      await audit(req, { action: 'EMAIL_TEST_SENT', newValue: { transport: kind } });
      const where = kind === 'file' ? 'saved in server/.mail (development — nothing was sent)' : `sent to ${to}`;
      sendSuccess(res, { data: { sent: true, transport: kind, to }, message: `Test email ${where}.` });
    } catch (err) {
      const code = String(err.code ?? 'ERROR');
      await audit(req, { action: 'EMAIL_TEST_FAILED', newValue: { errorCode: code } });
      throw new AppError(
        400,
        'EMAIL_TEST_FAILED',
        `The test email could not be sent (${code}): ${String(err.message).slice(0, 300)}`,
      );
    }
  });

  router.get('/admin/email-status', requirePermission('system.view_status'), async (req, res) => {
    sendSuccess(res, { data: await emailHealth() });
  });

  // ---------- Delivery log (NOT-003) ----------
  router.get(
    '/notifications/deliveries',
    requirePermission('notifications.view_deliveries'),
    validate(deliveriesSchema),
    async (req, res) => {
      const { status, page, limit } = v(req).query;
      const { rows, count } = await NotificationDelivery.findAndCountAll({
        where: status ? { status } : {},
        include: [
          {
            model: Notification,
            as: 'notification',
            attributes: ['id', 'eventCode', 'createdAt'],
            include: [
              {
                model: User,
                as: 'recipient',
                attributes: ['id'],
                include: [{ model: Employee, as: 'employee', attributes: ['displayName'] }],
              },
            ],
          },
        ],
        order: [
          ['attemptedAt', 'DESC'],
          ['id', 'DESC'],
        ],
        limit,
        offset: (page - 1) * limit,
      });
      sendSuccess(res, {
        data: rows.map((d) => ({
          id: Number(d.id),
          eventCode: d.notification.eventCode,
          recipient: d.notification.recipient?.employee?.displayName ?? null,
          attemptNo: d.attemptNo,
          status: d.status,
          errorCode: d.errorCode,
          attemptedAt: d.attemptedAt,
          sentAt: d.sentAt,
        })),
        meta: { page, limit, total: count },
      });
    },
  );

  return router;
}
