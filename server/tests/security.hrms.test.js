import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, Entity, sequelize } from '../src/database/models/index.js';
import * as hrmsRolesSeeder from '../src/database/seeders/20261129170100-hrms-roles-catalog.js';
import { buildApp, createCompany, createPerson, resetData, send, signIn } from './helpers.js';

/** Stage 15A — HRMS staff roles (row 184), split rights (row 186), no sensitive values in the audit log (row 190). */
const app = buildApp();
let c;
let admin;
let oes;

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
});

const hasKey = async (roleCode, key) => {
  const [resource, action] = key.split('.');
  const [rows] = await sequelize.query(
    `SELECT 1 FROM role_permissions rp JOIN roles r ON r.id = rp.role_id
       JOIN permissions p ON p.id = rp.permission_id AND p.action_code = :action
       JOIN resources res ON res.id = p.resource_id AND res.code = :resource
      WHERE r.code = :roleCode`,
    { replacements: { roleCode, resource, action } },
  );
  return rows.length > 0;
};

describe('HRMS staff roles (row 184)', () => {
  it('HR Admin: people, attendance, leave, requests for everyone; no payroll, no security, no Tasks', async () => {
    const hr = await createPerson({ role: 'HR_ADMIN', managerEmployeeId: c.admin.employee.id });
    const s = await signIn(app, { user: hr.user });
    expect((await s.agent.get('/api/v1/employees?status=ALL')).body.meta.total).toBeGreaterThanOrEqual(7); // company-wide
    expect((await s.agent.get(`/api/v1/hrms/dashboard?entityId=${oes.id}`)).status).toBe(200);
    expect((await s.agent.get('/api/v1/org/document-types')).status).toBe(200);
    expect((await s.agent.get('/api/v1/payroll/runs')).status).toBe(403);
    expect((await s.agent.get('/api/v1/access/roles')).status).toBe(403);
    expect((await s.agent.get('/api/v1/tasks')).status).toBe(403);
    expect(await hasKey('HR_ADMIN', 'attendance_months.reopen')).toBe(true);
    expect(await hasKey('HR_ADMIN', 'users.change_role')).toBe(false);
  });

  it('Payroll Admin: payroll and salaries; may read attendance; cannot change HR masters', async () => {
    const pay = await createPerson({ role: 'PAYROLL_ADMIN', managerEmployeeId: c.admin.employee.id });
    const s = await signIn(app, { user: pay.user });
    expect((await s.agent.get(`/api/v1/payroll/runs?entityId=${oes.id}`)).status).toBe(200);
    expect((await s.agent.get(`/api/v1/attendance/reports/monthly?entityId=${oes.id}&month=2026-10`)).status).toBe(200);
    const master = await send(s, 'post', '/api/v1/org/locations').send({
      entityId: Number(oes.id),
      code: 'X',
      name: 'X',
    });
    expect(master.status).toBe(403);
    expect(await hasKey('PAYROLL_ADMIN', 'salaries.approve')).toBe(true);
    expect(await hasKey('PAYROLL_ADMIN', 'settings.configure')).toBe(false);
  });

  it('their modules are fixed: HRMS on, Tasks off', async () => {
    const hr = await createPerson({ role: 'HR_ADMIN', managerEmployeeId: c.admin.employee.id });
    const res = await send(admin, 'put', `/api/v1/employees/${hr.employee.id}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });
    expect(res.status).toBe(409);
  });
});

describe('split rights (row 186)', () => {
  it('whoever could approve a month or view biometric keeps reopen and raw punches', async () => {
    await sequelize.query(
      `INSERT IGNORE INTO role_permissions (role_id, permission_id)
       SELECT r.id, p.id FROM roles r JOIN resources res ON res.code = 'biometric'
         JOIN permissions p ON p.resource_id = res.id AND p.action_code = 'view' WHERE r.code = 'MANAGER'`,
    );
    expect(await hasKey('MANAGER', 'biometric.view_raw')).toBe(false);
    await hrmsRolesSeeder.up(sequelize.getQueryInterface());
    expect(await hasKey('MANAGER', 'biometric.view_raw')).toBe(true);
    expect(await hasKey('ADMIN', 'attendance_months.reopen')).toBe(true);
    expect(await hasKey('EMPLOYEE', 'attendance_months.reopen')).toBe(false);
  });
});

describe('audit log keeps sensitive values out (row 190)', () => {
  it('never stores personal details, statutory numbers or passwords', async () => {
    await send(admin, 'put', `/api/v1/employees/${c.report.employee.id}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });
    await send(admin, 'put', `/api/v1/employees/${c.report.employee.id}/personal-profile`).send({
      dateOfBirth: '1987-03-14',
      personalPhone: '9123456789',
      address: '12 Secret Lane',
    });
    await send(admin, 'put', `/api/v1/entities/${oes.id}/statutory`).send({ pan: 'QWERT1234Z', tan: 'QWER12345T' });
    const logs = await AuditLog.findAll();
    const all = JSON.stringify(logs.map((l) => [l.oldValueJson, l.newValueJson, l.reason]));
    for (const secret of ['1987-03-14', '9123456789', 'Secret Lane', 'QWERT1234Z', 'QWER12345T', 'Correct-Horse']) {
      expect(all).not.toContain(secret);
    }
    expect(logs.map((l) => l.action)).toEqual(
      expect.arrayContaining(['PERSONAL_PROFILE_UPDATED', 'ENTITY_STATUTORY_UPDATED']),
    );
  });
});
