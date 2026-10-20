import { beforeEach, describe, expect, it } from 'vitest';
import { QueryTypes } from 'sequelize';
import {
  sequelize,
  AuditLog,
  EmailSettings,
  Notification,
  NotificationDelivery,
  NotificationPreference,
} from '../src/database/models/index.js';
import { alertAdminsIfEmailFailing, MAX_ATTEMPTS, sendPendingEmails } from '../src/jobs/emailSender.js';
import { dispatchOutbox } from '../src/jobs/outboxDispatcher.js';
import { decryptSecret, encryptSecret } from '../src/services/secretBox.js';
import { renderEmail, templateErrors } from '../src/services/emailTemplates.js';
import { PASSWORD, buildApp, createCompany, resetData, send, sentMail, signIn } from './helpers.js';

const app = buildApp();
let c;
let admin;
const eid = (person) => Number(person.employee.id);
const minutes = (n) => new Date(Date.now() + n * 60000);

async function reauth(session) {
  const res = await send(session, 'post', '/api/v1/auth/reauth').send({ password: PASSWORD });
  return res.body.data.reauthToken;
}
const smtp = {
  fromName: 'OlivePulse',
  fromAddress: 'no-reply@example.com',
  host: 'smtp.example.com',
  port: 587,
  username: 'mailer@example.com',
  password: 'Sup3r-Secret-SMTP',
  tlsMode: 'STARTTLS',
  active: false,
};
const saveSettings = async (session, body) => {
  // Get the password confirmation first: a supertest request must not wait for another request.
  const token = await reauth(session);
  return send(session, 'put', '/api/v1/admin/email-settings').set('X-Reauth-Token', token).send(body);
};
async function assignTo(person, title = 'Quarterly salary review') {
  await send(admin, 'post', '/api/v1/tasks').send({ title, assigneeEmployeeId: eid(person) });
  await dispatchOutbox();
}

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
});

describe('the SMTP password (AUTH-004, D-6)', () => {
  it('is encrypted with EMAIL_SECRET_KEY and cannot be read with anything else', () => {
    const stored = encryptSecret('Sup3r-Secret-SMTP');
    expect(stored).toMatch(/^v1:/);
    expect(stored).not.toContain('Sup3r');
    expect(decryptSecret(stored)).toBe('Sup3r-Secret-SMTP');
    const [v, iv, tag, data] = stored.split(':');
    expect(decryptSecret([v, iv, tag, `${data.slice(0, -2)}AA`].join(':'))).toBeNull(); // tampered
  });

  it('needs a password confirmation, is stored only encrypted and is never shown again', async () => {
    const noReauth = await send(admin, 'put', '/api/v1/admin/email-settings').send(smtp);
    expect(noReauth.body.error.code).toBe('REAUTH_REQUIRED');

    const saved = await saveSettings(admin, smtp);
    expect(saved.status).toBe(200);
    expect(JSON.stringify(saved.body)).not.toContain('Sup3r');
    expect(saved.body.data.settings).toMatchObject({
      host: 'smtp.example.com',
      hasPassword: true,
      passwordReadable: true,
    });
    const [row] = await sequelize.query('SELECT encrypted_secret_ref FROM email_settings', { type: QueryTypes.SELECT });
    expect(row.encrypted_secret_ref).not.toContain('Sup3r');

    // Saving again without a password keeps the stored one.
    await saveSettings(admin, { ...smtp, password: undefined, fromName: 'OlivePulse HR' });
    expect(decryptSecret((await EmailSettings.findOne()).encryptedSecretRef)).toBe('Sup3r-Secret-SMTP');

    const audits = await AuditLog.findAll({ where: { action: 'EMAIL_SETTINGS_CHANGED' } });
    expect(JSON.stringify(audits.map((a) => a.newValueJson))).not.toContain('Sup3r');
    expect(audits[0].newValueJson.password).toBe('changed');

    const manager = await signIn(app, { user: c.manager.user });
    expect((await manager.agent.get('/api/v1/admin/email-settings')).status).toBe(403);
  });

  it('refuses to switch on a user name without a password', async () => {
    const res = await saveSettings(admin, { ...smtp, password: undefined, active: true });
    expect(res.body.error.details[0].field).toBe('password');
  });
});

describe('test email and health (NOT-003)', () => {
  it('sends the test only to the Admin themselves', async () => {
    const res = await send(admin, 'post', '/api/v1/admin/email-settings/test').send({ to: 'someone@else.com' });
    expect(res.status).toBe(200);
    expect(sentMail).toEqual([expect.objectContaining({ to: c.admin.user.email, subject: 'OlivePulse: test email' })]);
    expect(await AuditLog.count({ where: { action: 'EMAIL_TEST_SENT' } })).toBe(1);
  });

  it('reports health from the delivery log', async () => {
    expect((await admin.agent.get('/api/v1/admin/email-status')).body.data.status).toBe('unknown');
    await assignTo(c.report);
    await sendPendingEmails();
    const up = (await admin.agent.get('/api/v1/admin/email-status')).body.data;
    expect(up).toMatchObject({ status: 'up', sent24h: 1, transport: { kind: 'memory' } });

    await assignTo(c.indirect);
    await sendPendingEmails({ send: failing });
    expect((await admin.agent.get('/api/v1/admin/email-status')).body.data).toMatchObject({
      status: 'down',
      lastFailure: { errorCode: 'ECONNECTION' },
    });
  });

  it('counts test emails too: a real one shows "up" before any notification email, a later failure "down"', async () => {
    const status = async () => (await admin.agent.get('/api/v1/admin/email-status')).body.data;
    const testEmail = (action, newValueJson, secondsAgo) =>
      AuditLog.create({
        actorUserId: c.admin.user.id,
        action,
        resourceType: 'email_settings',
        newValueJson,
        createdAt: new Date(Date.now() - secondsAgo * 1000),
      });

    // Saved as a file in development: nothing really left, so still "unknown".
    await testEmail('EMAIL_TEST_SENT', { transport: 'file' }, 30);
    expect((await status()).status).toBe('unknown');

    await testEmail('EMAIL_TEST_SENT', { transport: 'smtp-admin' }, 20);
    expect(await status()).toMatchObject({ status: 'up', lastFailure: null, sent24h: 0 });

    await testEmail('EMAIL_TEST_FAILED', { errorCode: 'EAUTH' }, 10);
    expect(await status()).toMatchObject({ status: 'down', lastFailure: { errorCode: 'EAUTH' } });

    // A notification email sent after the failure brings it back up.
    await assignTo(c.report);
    await sendPendingEmails();
    expect((await status()).status).toBe('up');
  });
});

const failing = async () => {
  const err = new Error('connect ECONNREFUSED');
  err.code = 'ECONNECTION';
  throw err;
};

describe('notification emails (NOT-002, NOT-003)', () => {
  it('emails only the recipient, with a subject and text that reveal nothing private, once', async () => {
    await assignTo(c.report, 'Quarterly salary review');
    expect(await sendPendingEmails()).toMatchObject({ sent: 1 });
    expect(await sendPendingEmails()).toMatchObject({ sent: 0 });
    expect(sentMail).toHaveLength(1);
    const [mail] = sentMail;
    expect(mail.to).toBe(c.report.user.email);
    expect(mail.subject).toBe('OlivePulse: you have a new task');
    expect(`${mail.subject} ${mail.text}`).not.toContain('salary');
    expect(mail.text).toMatch(/http:\/\/localhost:5173\/tasks\/\d+/);
    expect(mail.text).toContain('/me/notifications');
    expect(await NotificationDelivery.count({ where: { status: 'SENT' } })).toBe(1);
  });

  it('skips rules without email and people who switched it off', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    const report = await signIn(app, { user: c.report.user });
    // Completion emails are off by default (D-65).
    let task = (await send(manager, 'post', '/api/v1/tasks').send({ title: 'x', assigneeEmployeeId: eid(c.report) }))
      .body.data;
    task = (
      await send(report, 'post', `/api/v1/tasks/${task.id}/transition`).send({ toStatus: 'IN_PROGRESS', rowVersion: 1 })
    ).body.data;
    await send(report, 'post', `/api/v1/tasks/${task.id}/transition`).send({ toStatus: 'COMPLETED', rowVersion: 2 });
    await dispatchOutbox();

    const prefs = (await report.agent.get('/api/v1/notifications/preferences')).body.data;
    expect(prefs.find((p) => p.eventCode === 'TASK_ASSIGNED')).toEqual({
      eventCode: 'TASK_ASSIGNED',
      emailAvailable: true,
      emailEnabled: true,
    });
    expect(prefs.find((p) => p.eventCode === 'TASK_COMPLETED').emailAvailable).toBe(false);
    await send(report, 'put', '/api/v1/notifications/preferences').send({
      preferences: [{ eventCode: 'TASK_ASSIGNED', emailEnabled: false }],
    });

    expect(await sendPendingEmails()).toMatchObject({ sent: 0, skipped: 2 });
    const skipped = await NotificationDelivery.findAll({ where: { status: 'SKIPPED' } });
    expect(skipped.map((d) => d.errorCode).sort()).toEqual(['EMAIL_OFF', 'PREFERENCE_OFF']);
    expect(await NotificationPreference.count()).toBe(1);
    expect(sentMail).toHaveLength(0);
  });

  it('retries with backoff, gives up after 5 attempts and logs every attempt', async () => {
    await assignTo(c.report);
    expect(await sendPendingEmails({ send: failing })).toMatchObject({ failed: 1 });
    expect(await sendPendingEmails({ send: failing })).toMatchObject({ failed: 0 }); // waits 1 minute first
    for (const [at, expected] of [
      [2, 'FAILED'],
      [8, 'FAILED'],
      [40, 'FAILED'],
      [170, 'GAVE_UP'],
    ]) {
      await sendPendingEmails({ now: minutes(at), send: failing });
      const last = await NotificationDelivery.findOne({ order: [['attemptNo', 'DESC']] });
      expect(last.status).toBe(expected);
      // Make the next wait start from this pretend time.
      await last.update({ attemptedAt: minutes(at) });
    }
    expect(await NotificationDelivery.count()).toBe(MAX_ATTEMPTS);
    expect(await sendPendingEmails({ now: minutes(600), send: failing })).toMatchObject({ failed: 0 });
  });

  it('never sends twice when another worker is already sending it', async () => {
    await assignTo(c.report);
    const [notification] = await Notification.findAll();
    await NotificationDelivery.create({ notificationId: notification.id, attemptNo: 1, status: 'SENDING' });
    expect(await sendPendingEmails()).toMatchObject({ sent: 0 });
    expect(sentMail).toHaveLength(0);
    // A SENDING row older than 10 minutes was interrupted: it is retried.
    expect(await sendPendingEmails({ now: minutes(11) })).toMatchObject({ sent: 1 });
  });

  it('warns Admins in the app — not by email — when emails keep failing, at most once per 6 hours', async () => {
    for (const person of [c.report, c.indirect, c.peerReport]) await assignTo(person);
    await sendPendingEmails({ send: failing });
    expect(await alertAdminsIfEmailFailing()).toBe(1);
    expect(await alertAdminsIfEmailFailing()).toBe(0);
    const [alert] = await Notification.findAll({ where: { eventCode: 'EMAIL_FAILING' } });
    expect(alert.recipientUserId).toBe(c.admin.user.id);
    await sendPendingEmails();
    expect(sentMail.some((m) => m.to === c.admin.user.email)).toBe(false); // the alert itself is in-app only
  });
});

describe('the failing-email alert', () => {
  it('alerts when the last three attempts failed, even if an email went out earlier', async () => {
    await assignTo(c.manager);
    await sendPendingEmails(); // one success first
    for (const person of [c.report, c.indirect]) await assignTo(person);
    await sendPendingEmails({ send: failing });
    expect(await alertAdminsIfEmailFailing()).toBe(0); // only two failures in a row
    await assignTo(c.peerReport);
    await sendPendingEmails({ send: failing });
    expect(await alertAdminsIfEmailFailing()).toBe(1);
  });
});

describe('email templates (D-65, D-66)', () => {
  it('only allows safe placeholders, and the subject only {{appName}}', () => {
    expect(templateErrors({ subject: 'Hi {{firstName}}', body: 'x' }).emailSubject).toMatch(/only use \{\{appName\}\}/);
    expect(templateErrors({ subject: 'x', body: '{{taskTitle}}' }).emailBody).toMatch(/Unknown placeholder/);
    expect(templateErrors({ subject: '{{appName}} news', body: 'Hi {{firstName}}, see {{link}}' })).toEqual({});
    const email = renderEmail(
      { subject: '{{appName}}:\nhi', body: 'Hi {{firstName}} {{link}}' },
      { firstName: 'Sam', link: 'L', appUrl: 'U' },
    );
    expect(email.subject).toBe('OlivePulse: hi'); // no line breaks in subjects
    expect(email.text).toMatch(/^Hi Sam L/);
  });

  it('lets the Admin edit and reset a template; the email uses it', async () => {
    const bad = await send(admin, 'patch', '/api/v1/notifications/settings/rules/TASK_ASSIGNED').send({
      emailSubject: 'New task: {{taskTitle}}',
    });
    expect(bad.body.error.details[0].field).toBe('emailSubject');
    const ok = await send(admin, 'patch', '/api/v1/notifications/settings/rules/TASK_ASSIGNED').send({
      emailSubject: '{{appName}} — work for you',
      emailBody: 'Hi {{firstName}}, open {{link}}',
    });
    expect(ok.body.data).toMatchObject({ email: true, emailSubject: '{{appName}} — work for you' });
    await assignTo(c.report);
    await sendPendingEmails();
    expect(sentMail[0].subject).toBe('OlivePulse — work for you');

    const reset = await send(admin, 'patch', '/api/v1/notifications/settings/rules/TASK_ASSIGNED').send({
      resetEmail: true,
    });
    expect(reset.body.data.emailSubject).toBe('{{appName}}: you have a new task');
  });

  it('shows the delivery log to Admins only', async () => {
    await assignTo(c.report);
    await sendPendingEmails();
    const log = (await admin.agent.get('/api/v1/notifications/deliveries')).body;
    expect(log.data[0]).toMatchObject({ eventCode: 'TASK_ASSIGNED', status: 'SENT', attemptNo: 1 });
    const manager = await signIn(app, { user: c.manager.user });
    expect((await manager.agent.get('/api/v1/notifications/deliveries')).status).toBe(403);
  });
});
