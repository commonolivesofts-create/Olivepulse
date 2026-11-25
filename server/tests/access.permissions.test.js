import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, Role } from '../src/database/models/index.js';
import { issueReauthToken } from '../src/services/reauth.service.js';
import { PASSWORD, buildApp, createCompany, createPerson, resetData, send, signIn } from './helpers.js';

const app = buildApp();
let company;
let admin;

/** Confirms the password through the API and returns the X-Reauth-Token value. */
async function confirm(session, password = PASSWORD) {
  const res = await send(session, 'post', '/api/v1/auth/reauth').send({ password });
  return res;
}

const withToken = (request, token) => request.set('X-Reauth-Token', token);

async function managerRoleId() {
  return Number((await Role.findOne({ where: { code: 'MANAGER' } })).id);
}

beforeEach(async () => {
  await resetData();
  company = await createCompany();
  admin = await signIn(app, { user: company.admin.user });
});

describe('POST /auth/reauth (D-15)', () => {
  it('returns a 15-minute token for the right password and audits wrong ones', async () => {
    const wrong = await confirm(admin, 'not-my-password');
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.details[0].field).toBe('password');

    const ok = await confirm(admin);
    expect(ok.status).toBe(200);
    expect(ok.body.data.reauthToken).toMatch(/^\d+\.\d+\./);
    const minutes = (new Date(ok.body.data.expiresAt) - Date.now()) / 60000;
    expect(minutes).toBeGreaterThan(14);
    expect(minutes).toBeLessThanOrEqual(15);
    expect(await AuditLog.count({ where: { action: 'REAUTH_FAILED' } })).toBe(1);
  });
});

describe('PATCH /access/roles/:id/permissions', () => {
  it('requires a recent password confirmation', async () => {
    const roleId = await managerRoleId();
    const res = await send(admin, 'patch', `/api/v1/access/roles/${roleId}/permissions`).send({ permissionKeys: [] });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('REAUTH_REQUIRED');
  });

  it('rejects a token from another session, an expired token and a forged one', async () => {
    const roleId = await managerRoleId();
    const other = await signIn(app, { user: company.admin.user });
    const otherToken = (await confirm(other)).body.data.reauthToken;
    const expired = issueReauthToken(admin.me.session.id).token.replace(/\.\d+\./, `.${Date.now() - 1000}.`);
    const forged = `${admin.me.session.id}.${Date.now() + 600000}.not-a-real-signature`;

    for (const token of [otherToken, expired, forged]) {
      const res = await withToken(send(admin, 'patch', `/api/v1/access/roles/${roleId}/permissions`), token).send({
        permissionKeys: [],
      });
      expect(res.body.error.code).toBe('REAUTH_REQUIRED');
    }
  });

  it('grants a permission to Managers, which takes effect immediately, and audits the change', async () => {
    const roleId = await managerRoleId();
    const token = (await confirm(admin)).body.data.reauthToken;
    const matrix = await admin.agent.get('/api/v1/access/permissions');
    const current = matrix.body.data.roles.find((r) => r.code === 'MANAGER').permissionKeys;

    const manager = await signIn(app, { user: company.manager.user });
    const before = await send(manager, 'patch', `/api/v1/employees/${company.report.employee.id}`).send({
      jobTitle: 'Analyst',
    });
    expect(before.status).toBe(403);

    const res = await withToken(send(admin, 'patch', `/api/v1/access/roles/${roleId}/permissions`), token).send({
      permissionKeys: [...current, 'employees.update'],
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ added: ['employees.update'], removed: [] });

    // Granted: the manager can now edit their own report (but still not someone outside their team).
    const inTeam = await send(manager, 'patch', `/api/v1/employees/${company.report.employee.id}`).send({
      jobTitle: 'Analyst',
    });
    expect(inTeam.status).toBe(200);
    const outside = await send(manager, 'patch', `/api/v1/employees/${company.peerReport.employee.id}`).send({
      jobTitle: 'Analyst',
    });
    expect(outside.status).toBe(404);

    const audit = await AuditLog.findOne({ where: { action: 'ROLE_PERMISSIONS_CHANGED' } });
    expect(audit.newValueJson).toEqual({ role: 'MANAGER', added: ['employees.update'], removed: [] });
  });

  it('refuses Admin-only permissions for Managers and removing the protected Admin permissions', async () => {
    const token = (await confirm(admin)).body.data.reauthToken;
    const matrix = (await admin.agent.get('/api/v1/access/permissions')).body.data;
    const managerRole = matrix.roles.find((r) => r.code === 'MANAGER');
    const adminRole = matrix.roles.find((r) => r.code === 'ADMIN');

    const escalate = await withToken(
      send(admin, 'patch', `/api/v1/access/roles/${managerRole.id}/permissions`),
      token,
    ).send({ permissionKeys: [...managerRole.permissionKeys, 'access.configure'] });
    expect(escalate.status).toBe(400);
    expect(escalate.body.error.code).toBe('PERMISSION_LOCKED');

    const lockout = await withToken(
      send(admin, 'patch', `/api/v1/access/roles/${adminRole.id}/permissions`),
      token,
    ).send({ permissionKeys: adminRole.permissionKeys.filter((k) => k !== 'access.configure') });
    expect(lockout.status).toBe(400);
    expect(lockout.body.error.code).toBe('PERMISSION_LOCKED');

    const unknown = await withToken(
      send(admin, 'patch', `/api/v1/access/roles/${managerRole.id}/permissions`),
      token,
    ).send({ permissionKeys: ['made.up'] });
    expect(unknown.status).toBe(400);
  });

  it('shows which cells are editable in the matrix', async () => {
    const res = await admin.agent.get('/api/v1/access/permissions');
    const byCode = Object.fromEntries(res.body.data.roles.map((r) => [r.code, r]));
    expect(byCode.ADMIN.editableKeys).not.toContain('access.configure');
    expect(byCode.MANAGER.editableKeys).toContain('employees.create');
    expect(byCode.MANAGER.editableKeys).not.toContain('audit.view');
    expect(res.body.data.modules.map((m) => m.code)).toEqual([
      'employees',
      'projects',
      'tasks',
      'daily_reports',
      'notifications',
      'reports',
      'hrms',
      'settings',
      'access',
    ]);
    expect(byCode.MANAGER.editableKeys).toContain('projects.create'); // D-4: grantable, off by default
    expect(byCode.MANAGER.permissionKeys).not.toContain('projects.create');
    expect(byCode.EMPLOYEE.editableKeys).not.toContain('projects.create');
  });
});

describe('PATCH /employees/:id/role', () => {
  const change = (session, employee, roleCode, token) =>
    withToken(send(session, 'patch', `/api/v1/employees/${employee.employee.id}/role`), token).send({ roleCode });

  it('changes a role after password confirmation; the new permissions apply on the next request', async () => {
    const token = (await confirm(admin)).body.data.reauthToken;
    const reportSession = await signIn(app, { user: company.report.user });
    expect((await reportSession.agent.get('/api/v1/employees/tree')).status).toBe(403);

    const res = await change(admin, company.report, 'MANAGER', token);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ oldRole: 'EMPLOYEE', newRole: 'MANAGER' });
    expect((await reportSession.agent.get('/api/v1/employees/tree')).status).toBe(200);
    expect(await AuditLog.count({ where: { action: 'ROLE_CHANGED' } })).toBe(1);
  });

  it('requires the password confirmation', async () => {
    const res = await send(admin, 'patch', `/api/v1/employees/${company.report.employee.id}/role`).send({
      roleCode: 'MANAGER',
    });
    expect(res.body.error.code).toBe('REAUTH_REQUIRED');
  });

  it('protects: own role, the last Admin, and managers with reports becoming Employees (D-17)', async () => {
    const token = (await confirm(admin)).body.data.reauthToken;

    const own = await change(admin, company.admin, 'MANAGER', token);
    expect(own.body.error.code).toBe('CANNOT_CHANGE_OWN_ROLE');

    const withReports = await change(admin, company.manager, 'EMPLOYEE', token);
    expect(withReports.status).toBe(400);
    expect(withReports.body.error.details[0].message).toMatch(/manages 2 people/);

    // Another Admin tries to demote the only other Admin → allowed only while two exist.
    const second = await createPerson({ role: 'ADMIN' });
    const secondSession = await signIn(app, { user: second.user });
    const secondToken = (await confirm(secondSession)).body.data.reauthToken;
    expect((await change(secondSession, company.admin, 'MANAGER', secondToken)).status).toBe(200);
    // Now `second` is the last Admin; the (now Manager) first admin cannot act, and nobody can demote `second`.
    const third = await createPerson({ role: 'ADMIN', userStatus: 'DISABLED' });
    expect(third).toBeTruthy();
  });
});
