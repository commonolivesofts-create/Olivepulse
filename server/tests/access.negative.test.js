import { beforeAll, describe, expect, it } from 'vitest';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/**
 * Negative-permission suite (master prompt acceptance #2, risk R-01): every Admin-only route
 * called by a Manager and an Employee must be refused, even with a valid session and CSRF token.
 */
const app = buildApp();
let company;

const ADMIN_ONLY = (c) => [
  ['get', '/api/v1/access/roles'],
  ['get', '/api/v1/access/resources'],
  ['get', '/api/v1/access/permissions'],
  ['patch', '/api/v1/access/roles/1/permissions', { permissionKeys: [] }],
  ['patch', `/api/v1/employees/${c.report.employee.id}/role`, { roleCode: 'ADMIN' }],
  ['get', '/api/v1/admin/audit'],
  ['get', '/api/v1/admin/audit/actions'],
  ['get', `/api/v1/employees/${c.report.employee.id}/audit`],
  ['get', '/api/v1/admin/sessions'],
  ['delete', '/api/v1/admin/sessions/1'],
  ['post', `/api/v1/employees/${c.report.employee.id}/revoke-sessions`],
  ['post', '/api/v1/employees', { firstName: 'A', lastName: 'B', email: 'a@example.com' }],
  ['get', '/api/v1/employees/form-options'],
  ['patch', `/api/v1/employees/${c.report.employee.id}`, { jobTitle: 'X' }],
  ['patch', `/api/v1/employees/${c.report.employee.id}/status`, { status: 'INACTIVE' }],
  ['patch', `/api/v1/employees/${c.report.employee.id}/manager`, { managerEmployeeId: null }],
  ['patch', `/api/v1/employees/${c.report.employee.id}/reports-policy`, { dailyRequirementOverride: 'EXEMPT' }],
  ['post', `/api/v1/employees/${c.report.employee.id}/resend-invite`],
];

describe('Admin-only routes refuse Managers and Employees', () => {
  beforeAll(async () => {
    await resetData();
    company = await createCompany();
  });

  for (const who of ['manager', 'indirect']) {
    it(`${who === 'manager' ? 'Manager' : 'Employee'} gets 403 on every Admin-only route`, async () => {
      const session = await signIn(app, { user: company[who].user });
      for (const [method, url, body] of ADMIN_ONLY(company)) {
        const res = await send(session, method, url).send(body);
        expect(res.status, `${method.toUpperCase()} ${url}`).toBe(403);
        expect(res.body.error.code, `${method.toUpperCase()} ${url}`).toBe('FORBIDDEN');
      }
    });
  }

  it('Employees cannot open the reporting tree; Managers cannot see outside their team', async () => {
    const employee = await signIn(app, { user: company.indirect.user });
    expect((await employee.agent.get('/api/v1/employees/tree')).status).toBe(403);

    const manager = await signIn(app, { user: company.manager.user });
    for (const outsider of [company.admin, company.peerManager, company.peerReport]) {
      expect((await manager.agent.get(`/api/v1/employees/${outsider.employee.id}`)).status).toBe(404);
      expect((await manager.agent.get(`/api/v1/employees/${outsider.employee.id}/reports-policy`)).status).toBe(404);
    }
  });

  it('signed-out callers get 401 everywhere', async () => {
    const { agent } = await signIn(app, { user: company.report.user });
    await agent.post('/api/v1/auth/logout').set('Origin', 'http://localhost:5173');
    const anonymous = (await import('supertest')).default(app);
    for (const url of [
      '/api/v1/employees',
      '/api/v1/admin/audit',
      '/api/v1/access/permissions',
      '/api/v1/admin/sessions',
    ]) {
      expect((await anonymous.get(url)).status, url).toBe(401);
    }
  });
});
