import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, Employee, Permission, Resource, Role, RolePermission } from '../src/database/models/index.js';
import { MAX_EMAIL_CSV_BYTES, emailReport } from '../src/modules/reports/reportEmail.js';
import { sentMail } from '../src/services/mail/mail.service.js';
import { addDays, localDate } from '../src/utils/workTime.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/**
 * "Email report" (D-133 … D-141): the attachment is byte for byte the CSV that "Download CSV" gives for the same tab,
 * filters, sorting and person; only listed people or allowed domains receive it; reports.export is needed; every
 * send is audited without the data and counts against the download limit.
 */
// The same small download limit as the download tests (5 per 15 minutes), so sharing it is visible.
const app = buildApp({ rateLimits: { exports: 5 } });
let c;
let admin;
const today = () => localDate(new Date(), 'UTC');
const eid = (person) => Number(person.employee.id);
const api = (path) => `/api/v1${path}`;
const download = async (session, path) => (await session.agent.get(api(`/reports${path}`))).text;
const email = (session, path, to = 'colleague@olivesofts.com') =>
  send(session, 'post', api(`/reports${path}`)).send({ to });
const lastAttachment = () => sentMail.at(-1).attachments[0];

async function project(name, members) {
  const res = await send(admin, 'post', api('/projects')).send({ name, ownerEmployeeId: eid(c.manager) });
  for (const person of members) {
    await send(admin, 'post', api(`/projects/${res.body.data.id}/members`)).send({ employeeId: eid(person) });
  }
  return res.body.data;
}

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  await Employee.update({ hiredOn: addDays(today(), -30) }, { where: {} });
  admin = await signIn(app, { user: c.admin.user });
  await send(admin, 'put', api('/admin/work-calendar')).send({
    timezone: 'UTC',
    workingWeekdays: [1, 2, 3, 4, 5, 6, 7],
    activeFrom: addDays(today(), -10),
  });
});

describe('the emailed CSV is the downloaded CSV (D-134)', () => {
  it('for Task performance with a project filter and sorting, and for the work summary', async () => {
    const barkat = await project('Barkat Capital', [c.report, c.peerReport]);
    const other = await project('Other work', [c.report]);
    for (const [title, projectId, person, priority] of [
      ['Prepare the pitch', barkat.id, c.report, 'HIGH'],
      ['Check the numbers', barkat.id, c.peerReport, 'LOW'],
      ['Not in Barkat', other.id, c.report, 'MEDIUM'],
    ]) {
      await send(admin, 'post', api('/tasks')).send({ title, projectId, assigneeEmployeeId: eid(person), priority });
    }

    const query = `?projectId=${barkat.id}&when=any&sort=priority&order=desc`;
    const csv = await download(admin, `/tasks${query}&format=csv`);
    const res = await email(admin, `/tasks/email${query}`);
    expect(res.status).toBe(200);
    expect(res.body.message).toBe('Report sent to colleague@olivesofts.com: Task performance, 2 rows.');
    expect(lastAttachment().content).toBe(csv);
    expect(lastAttachment().filename).toMatch(/^task-performance_.*\.csv$/);
    expect(csv).toContain('Prepare the pitch');
    expect(csv).not.toContain('Not in Barkat');

    // Subject: app and report name only; body: report, period, filters in words, rows, sender (D-137).
    const mail = sentMail.at(-1);
    expect(mail.to).toBe('colleague@olivesofts.com');
    expect(mail.subject).toBe('OlivePulse: Task performance report');
    expect(mail.text).toContain(`${c.admin.employee.displayName} sent you the "Task performance" report`);
    expect(mail.text).toContain(`Filters: Project: ${barkat.projectCode} · Barkat Capital; Tasks: any time`);
    expect(mail.text).toContain('Rows: 2');
    expect(mail.text).not.toContain('Prepare the pitch'); // the data is only in the attachment

    const summary = await download(admin, '/employees?format=csv');
    await email(admin, '/employees/email');
    expect(lastAttachment().content).toBe(summary);
  });

  it("uses the sender's own scope: a Manager's email holds only their team's rows", async () => {
    await send(admin, 'post', api('/tasks')).send({ title: 'Team task', assigneeEmployeeId: eid(c.report) });
    await send(admin, 'post', api('/tasks')).send({ title: 'Other team task', assigneeEmployeeId: eid(c.peerReport) });
    const manager = await signIn(app, { user: c.manager.user });
    const res = await email(manager, '/tasks/email?when=any');
    expect(res.status).toBe(200);
    const csv = lastAttachment().content;
    expect(csv).toContain('Team task');
    expect(csv).not.toContain('Other team task');
    expect(csv).toBe(await download(manager, '/tasks?when=any&format=csv'));
  });
});

describe('who may send and receive (D-133, D-135)', () => {
  it('only listed people or addresses in an allowed domain; the server checks, not only the dialog', async () => {
    for (const to of ['someone@gmail.com', 'x@olivesofts.com.evil.io', 'not-an-address']) {
      const res = await email(admin, '/employees/email', to);
      expect(res.status, to).toBe(400);
      expect(res.body.error.details[0].field).toBe('to');
    }
    expect(sentMail).toHaveLength(0);

    // The list starts empty (D-135 B); an Admin adds people and may change the domain.
    expect((await admin.agent.get(api('/reports/email-options'))).body.data).toEqual({
      recipients: [],
      allowedDomains: ['olivesofts.com'],
    });
    const saved = await send(admin, 'put', api('/admin/settings/reports')).send({
      emailRecipients: [{ name: 'Report Reader', email: 'Reader@Example.org' }],
      allowedDomains: ['olivesofts.com'],
    });
    expect(saved.status).toBe(200);
    const listed = await email(admin, '/employees/email', 'reader@example.org');
    expect(listed.status).toBe(200);
    expect(listed.body.message).toMatch(/^Report sent to Report Reader \(reader@example\.org\)/);
    expect((await AuditLog.findOne({ where: { action: 'REPORT_SETTINGS_CHANGED' } })).newValueJson).toEqual({
      emailRecipients: [{ name: 'Report Reader', email: 'reader@example.org' }],
      allowedDomains: ['olivesofts.com'],
    });
    const badDomain = await send(admin, 'put', api('/admin/settings/reports')).send({ allowedDomains: ['@gmail'] });
    expect(badDomain.status).toBe(400);
  });

  it('needs reports.export (like the download); only Admins change the setting', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    expect(
      (await send(manager, 'put', api('/admin/settings/reports')).send({ allowedDomains: ['x.com'] })).status,
    ).toBe(403);
    const permission = await Permission.findOne({
      where: { actionCode: 'export' },
      include: [{ model: Resource, as: 'resource', where: { code: 'reports' } }],
    });
    const role = await Role.findOne({ where: { code: 'MANAGER' } });
    await RolePermission.destroy({ where: { roleId: role.id, permissionId: permission.id } });
    const withoutExport = await signIn(app, { user: c.manager.user });
    expect((await email(withoutExport, '/employees/email')).status).toBe(403);
    expect((await withoutExport.agent.get(api('/reports/email-options'))).status).toBe(403);
    expect(sentMail).toHaveLength(0);
  });
});

describe('audit, size and limits (D-138 … D-140)', () => {
  it('records every send in the audit log with the recipient, filters and row count — never the data', async () => {
    await send(admin, 'post', api('/tasks')).send({ title: 'Secret plan', assigneeEmployeeId: eid(c.report) });
    await email(admin, '/tasks/email?when=any&status=open');
    const entry = await AuditLog.findOne({ where: { action: 'REPORT_EMAILED' } });
    expect(entry).toMatchObject({ resourceType: 'report', resourceId: 'task_performance' });
    expect(entry.newValueJson).toMatchObject({
      recipient: 'colleague@olivesofts.com',
      rows: 1,
      result: 'sent',
      filters: 'Status: open; Tasks: any time (not only active in the period)',
    });
    expect(JSON.stringify(entry.newValueJson)).not.toContain('Secret plan');
  });

  it('refuses a CSV over 5 MB with a clear message, and sends nothing', async () => {
    const req = { auth: { user: { id: c.admin.user.id } }, id: 'test' };
    const csv = 'x'.repeat(MAX_EMAIL_CSV_BYTES + 1);
    await expect(
      emailReport(req, {
        code: 'task_performance',
        csv,
        filename: 'big.csv',
        rows: 1,
        period: { from: today(), to: today() },
        query: {},
        to: 'colleague@olivesofts.com',
      }),
    ).rejects.toMatchObject({
      statusCode: 413,
      code: 'REPORT_TOO_LARGE',
      message: expect.stringMatching(/Download the CSV instead/),
    });
    expect(sentMail).toHaveLength(0);
  });

  it('counts against the same limit as downloads', async () => {
    for (let i = 0; i < 3; i += 1) expect((await download(admin, '/employees?format=csv')).length).toBeGreaterThan(0);
    expect((await email(admin, '/employees/email')).status).toBe(200);
    expect((await email(admin, '/employees/email')).status).toBe(200);
    expect((await email(admin, '/employees/email')).status).toBe(429);
  });
});
