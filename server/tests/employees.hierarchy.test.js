import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, AuthSession, Employee, User } from '../src/database/models/index.js';
import { buildApp, createCompany, createPerson, resetData, send, signIn } from './helpers.js';

const app = buildApp();
let company;
let adminSession;

beforeEach(async () => {
  await resetData();
  company = await createCompany();
  adminSession = await signIn(app, { user: company.admin.user });
});

const setManager = (employee, managerId) =>
  send(adminSession, 'patch', `/api/v1/employees/${employee.employee.id}/manager`).send({
    managerEmployeeId: managerId == null ? null : Number(managerId),
  });

describe('PATCH /employees/:id/manager (loop protection, ACC-04)', () => {
  it('moves an employee and records the change', async () => {
    const res = await setManager(company.report, company.peerManager.employee.id);
    expect(res.status).toBe(200);
    expect(res.body.data.manager.id).toBe(Number(company.peerManager.employee.id));

    const audit = await AuditLog.findOne({ where: { action: 'MANAGER_CHANGED' } });
    expect(audit.oldValueJson).toEqual({ managerEmployeeId: Number(company.manager.employee.id) });
  });

  it('refuses to make someone their own manager', async () => {
    const res = await setManager(company.manager, company.manager.employee.id);
    expect(res.status).toBe(400);
  });

  it('refuses to create a loop through an indirect report', async () => {
    // subManager reports to manager, so manager cannot report to subManager.
    const res = await setManager(company.manager, company.subManager.employee.id);
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].message).toMatch(/reports to this employee/);
    const unchanged = await Employee.findByPk(company.manager.employee.id);
    expect(Number(unchanged.managerEmployeeId)).toBe(Number(company.admin.employee.id));
  });

  it('refuses an Employee-role or inactive person as manager (D-17)', async () => {
    expect((await setManager(company.indirect, company.report.employee.id)).status).toBe(400);

    const inactiveManager = await createPerson({ role: 'MANAGER', employeeStatus: 'INACTIVE' });
    expect((await setManager(company.indirect, inactiveManager.employee.id)).status).toBe(400);
  });

  it('a manager visibility change follows the new tree immediately (ACC-05)', async () => {
    await setManager(company.report, company.peerManager.employee.id);
    const oldBoss = await signIn(app, { user: company.manager.user });
    const newBoss = await signIn(app, { user: company.peerManager.user });
    expect((await oldBoss.agent.get(`/api/v1/employees/${company.report.employee.id}`)).status).toBe(404);
    expect((await newBoss.agent.get(`/api/v1/employees/${company.report.employee.id}`)).status).toBe(200);
  });
});

describe('PATCH /employees/:id/status (AC-02, D-17)', () => {
  it('deactivating someone with reports requires moving them', async () => {
    const missing = await send(
      adminSession,
      'patch',
      `/api/v1/employees/${company.subManager.employee.id}/status`,
    ).send({ status: 'INACTIVE' });
    expect(missing.status).toBe(400);
    expect(missing.body.error.details[0].field).toBe('moveReportsToEmployeeId');

    // Cannot move the reports to someone below the person being deactivated.
    const toDescendant = await send(
      adminSession,
      'patch',
      `/api/v1/employees/${company.manager.employee.id}/status`,
    ).send({ status: 'INACTIVE', moveReportsToEmployeeId: Number(company.subManager.employee.id) });
    expect(toDescendant.status).toBe(400);

    const ok = await send(adminSession, 'patch', `/api/v1/employees/${company.subManager.employee.id}/status`).send({
      status: 'INACTIVE',
      moveReportsToEmployeeId: Number(company.manager.employee.id),
      reason: 'Left the company',
    });
    expect(ok.status).toBe(200);
    expect(ok.body.data.status).toBe('INACTIVE');
    const moved = await Employee.findByPk(company.indirect.employee.id);
    expect(Number(moved.managerEmployeeId)).toBe(Number(company.manager.employee.id));
  });

  it('signs the person out everywhere and blocks sign-in; reactivation restores access', async () => {
    const reportSession = await signIn(app, { user: company.report.user });

    const res = await send(adminSession, 'patch', `/api/v1/employees/${company.report.employee.id}/status`).send({
      status: 'INACTIVE',
    });
    expect(res.status).toBe(200);
    expect((await reportSession.agent.get('/api/v1/auth/me')).status).toBe(401);
    expect(await AuthSession.count({ where: { userId: company.report.user.id, revokedAt: null } })).toBe(0);
    expect((await User.findByPk(company.report.user.id)).status).toBe('DISABLED');
    await expect(signIn(app, { user: company.report.user })).rejects.toThrow(/403/);

    // History is kept: the record still exists.
    expect(await Employee.findByPk(company.report.employee.id)).not.toBeNull();

    const back = await send(adminSession, 'patch', `/api/v1/employees/${company.report.employee.id}/status`).send({
      status: 'ACTIVE',
    });
    expect(back.status).toBe(200);
    await expect(signIn(app, { user: company.report.user })).resolves.toBeTruthy();
  });

  it('blocks deactivating your own account, but another Admin can deactivate you', async () => {
    const self = await send(adminSession, 'patch', `/api/v1/employees/${company.admin.employee.id}/status`).send({
      status: 'INACTIVE',
      moveReportsToEmployeeId: Number(company.manager.employee.id),
    });
    expect(self.status).toBe(400);
    expect(self.body.error.code).toBe('CANNOT_DEACTIVATE_SELF');

    const secondAdmin = await createPerson({ role: 'ADMIN' });
    const secondSession = await signIn(app, { user: secondAdmin.user });
    // Two admins: the first can be deactivated by the second…
    const first = await send(secondSession, 'patch', `/api/v1/employees/${company.admin.employee.id}/status`).send({
      status: 'INACTIVE',
      moveReportsToEmployeeId: Number(secondAdmin.employee.id),
    });
    expect(first.status).toBe(200);
  });
});

describe('reporting requirement (DAY-002)', () => {
  it('shows the effective value and records changes', async () => {
    const url = `/api/v1/employees/${company.report.employee.id}/reports-policy`;
    const before = await adminSession.agent.get(url);
    expect(before.body.data).toMatchObject({ override: 'INHERIT', companyDefault: true, required: true });

    const res = await send(adminSession, 'patch', url).send({ dailyRequirementOverride: 'EXEMPT' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ override: 'EXEMPT', required: false, source: 'OVERRIDE' });
    expect(await AuditLog.count({ where: { action: 'REPORT_POLICY_CHANGED' } })).toBe(1);
  });
});

describe('PATCH /employees/:id (profile fields)', () => {
  it('updates fields and audits old and new values', async () => {
    const res = await send(adminSession, 'patch', `/api/v1/employees/${company.report.employee.id}`).send({
      jobTitle: 'Senior Analyst',
      phone: '',
    });
    expect(res.status).toBe(200);
    expect(res.body.data.jobTitle).toBe('Senior Analyst');
    const audit = await AuditLog.findOne({ where: { action: 'EMPLOYEE_UPDATED' } });
    expect(audit.newValueJson).toMatchObject({ jobTitle: 'Senior Analyst' });
  });

  it('does not allow changing the email of an activated account', async () => {
    const res = await send(adminSession, 'patch', `/api/v1/employees/${company.report.employee.id}`).send({
      email: 'new@example.com',
    });
    expect(res.status).toBe(400);
  });
});
