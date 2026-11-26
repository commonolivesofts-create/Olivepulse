import { beforeEach, describe, expect, it } from 'vitest';
import { EmployeeDocument, Entity, Notification, NotificationRule, RequestType } from '../src/database/models/index.js';
import { remindExpiringDocuments } from '../src/modules/org/employeeDocuments.service.js';
import { remindPending } from '../src/modules/requests/hrRequests.service.js';
import { addDays, localDate } from '../src/utils/workTime.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 13A — HRMS notification rules: on / off, reminder interval, document review and expiry (rows 36, 188). */
const app = buildApp();
const today = () => localDate(new Date(), 'Asia/Kolkata');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');
let c;
let admin;
let me;
let oes;

const count = (userId, eventCode) => Notification.count({ where: { recipientUserId: userId, eventCode } });

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  for (const p of [c.manager, c.report]) {
    await send(admin, 'put', `/api/v1/employees/${p.employee.id}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });
    await send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
  }
  me = await signIn(app, { user: c.report.user });
});

describe('request notifications follow the rules (row 188)', () => {
  it('the Admin lists and switches the HRMS rules; switched off = no notice; the reminder uses its interval', async () => {
    const rules = (await admin.agent.get('/api/v1/notifications/settings/rules')).body.data.map((r) => r.eventCode);
    expect(rules).toEqual(expect.arrayContaining(['HR_REQUEST_WAITING', 'HR_REQUEST_REMINDER', 'DOCUMENT_EXPIRING']));

    await send(admin, 'patch', '/api/v1/notifications/settings/rules/HR_REQUEST_WAITING').send({ enabled: false });
    const type = await RequestType.findOne({ where: { code: 'OVERTIME' } });
    const ask = (day) =>
      send(me, 'post', '/api/v1/hr-requests').send({
        entityId: Number(oes.id),
        requestTypeId: Number(type.id),
        fromDate: addDays(today(), day),
        details: { minutes: 60 },
        reason: 'Stayed late',
      });
    const first = (await ask(-1)).body.data;
    expect(await count(c.manager.user.id, 'HR_REQUEST_WAITING')).toBe(0);

    // Reminder interval: 2 hours. A request waiting 3 hours is reminded once per interval.
    await send(admin, 'patch', '/api/v1/notifications/settings/rules/HR_REQUEST_REMINDER').send({
      escalationMinutes: 120,
    });
    await Notification.sequelize.query('UPDATE hr_requests SET updated_at = :at WHERE id = :id', {
      replacements: { at: new Date(Date.now() - 3 * 3600000), id: first.id },
    });
    expect((await remindPending()).reminded).toBe(1);
    await remindPending();
    expect(await count(c.manager.user.id, 'HR_REQUEST_REMINDER')).toBe(1);
    expect((await remindPending({ now: new Date(Date.now() + 2 * 3600000) })).reminded).toBe(1);
    expect(await count(c.manager.user.id, 'HR_REQUEST_REMINDER')).toBe(2);

    await NotificationRule.update({ enabled: false }, { where: { eventCode: 'HR_REQUEST_REMINDER' } });
    expect((await remindPending()).reminded).toBe(0);
  });
});

describe('document notifications (row 36)', () => {
  it('HR is told about uploads to review; HR and the person about expiring documents, once per milestone', async () => {
    const type = (
      await send(admin, 'post', '/api/v1/org/document-types').send({
        code: 'PASS',
        name: 'Passport',
        hrOnly: false,
        hasExpiry: true,
        employeeCanUpload: true,
      })
    ).body.data;
    const upload = await send(me, 'post', `/api/v1/employees/${c.report.employee.id}/documents`)
      .field('documentTypeId', String(type.id))
      .field('expiryDate', addDays(today(), 30))
      .attach('file', PDF, 'passport.pdf');
    expect(upload.status).toBe(201);
    expect(await count(c.admin.user.id, 'DOCUMENT_REVIEW_WAITING')).toBe(1);
    expect(await count(c.report.user.id, 'DOCUMENT_REVIEW_WAITING')).toBe(0);

    await send(admin, 'post', `/api/v1/employee-documents/${upload.body.data.id}/review`).send({ decision: 'APPROVE' });
    expect((await remindExpiringDocuments()).reminded).toBe(1);
    await remindExpiringDocuments();
    expect(await count(c.admin.user.id, 'DOCUMENT_EXPIRING')).toBe(1);
    expect(await count(c.report.user.id, 'DOCUMENT_EXPIRING')).toBe(1);

    // On the day of expiry: one more notice each.
    await EmployeeDocument.update({ expiryDate: today() }, { where: { id: upload.body.data.id } });
    await remindExpiringDocuments();
    expect(await count(c.report.user.id, 'DOCUMENT_EXPIRING')).toBe(2);
  });
});
