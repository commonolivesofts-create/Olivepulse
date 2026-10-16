import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog } from '../src/database/models/index.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

const app = buildApp();
let company;
let admin;

beforeEach(async () => {
  await resetData();
  company = await createCompany();
  admin = await signIn(app, { user: company.admin.user });
});

describe('audit log (SEC-06, AC-11 groundwork)', () => {
  it('lists records newest first with readable actor and resource names', async () => {
    await send(admin, 'patch', `/api/v1/employees/${company.report.employee.id}`).send({ jobTitle: 'Lead Analyst' });

    const res = await admin.agent.get('/api/v1/admin/audit?action=EMPLOYEE_UPDATED');
    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(1);
    const [entry] = res.body.data;
    expect(entry.actor.name).toBe(company.admin.employee.displayName);
    expect(entry.resource).toMatchObject({ type: 'employee', label: company.report.employee.displayName });
    expect(entry.newValue).toEqual({ jobTitle: 'Lead Analyst' });
    expect(entry.requestId).toBeTruthy();
  });

  it("shows one employee's history (employee record and login) and filters by date", async () => {
    await send(admin, 'patch', `/api/v1/employees/${company.report.employee.id}/reports-policy`).send({
      dailyRequirementOverride: 'EXEMPT',
    });
    await signIn(app, { user: company.report.user }); // LOGIN_SUCCEEDED on their user record

    const history = await admin.agent.get(`/api/v1/employees/${company.report.employee.id}/audit`);
    const actions = history.body.data.map((row) => row.action);
    expect(actions).toEqual(expect.arrayContaining(['REPORT_POLICY_CHANGED', 'LOGIN_SUCCEEDED']));
    expect(history.body.data.every((row) => row.resource.employeeId === Number(company.report.employee.id))).toBe(true);

    const future = new Date(Date.now() + 3600000).toISOString();
    const none = await admin.agent.get(`/api/v1/admin/audit?from=${encodeURIComponent(future)}`);
    expect(none.body.data).toEqual([]);
  });

  it('offers the list of recorded actions for the filter', async () => {
    const res = await admin.agent.get('/api/v1/admin/audit/actions');
    expect(res.body.data).toContain('LOGIN_SUCCEEDED');
  });
});

describe('admin session management', () => {
  it("lists everyone's active sessions and signs one out", async () => {
    const report = await signIn(app, { user: company.report.user });
    const list = await admin.agent.get(`/api/v1/admin/sessions?q=${encodeURIComponent(company.report.user.email)}`);
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].employee.displayName).toBe(company.report.employee.displayName);

    const res = await send(admin, 'delete', `/api/v1/admin/sessions/${list.body.data[0].id}`);
    expect(res.status).toBe(200);
    expect((await report.agent.get('/api/v1/auth/me')).status).toBe(401);
    expect(await AuditLog.count({ where: { action: 'SESSION_REVOKED_BY_ADMIN' } })).toBe(1);

    const again = await send(admin, 'delete', `/api/v1/admin/sessions/${list.body.data[0].id}`);
    expect(again.status).toBe(404);
  });

  it('signs a person out of every device', async () => {
    const laptop = await signIn(app, { user: company.report.user });
    const phone = await signIn(app, { user: company.report.user });
    const res = await send(admin, 'post', `/api/v1/employees/${company.report.employee.id}/revoke-sessions`);
    expect(res.body.data.revoked).toBe(2);
    expect((await laptop.agent.get('/api/v1/auth/me')).status).toBe(401);
    expect((await phone.agent.get('/api/v1/auth/me')).status).toBe(401);

    const own = await send(admin, 'post', `/api/v1/employees/${company.admin.employee.id}/revoke-sessions`);
    expect(own.status).toBe(400);
  });
});
