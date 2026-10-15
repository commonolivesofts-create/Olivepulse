import { beforeAll, describe, expect, it } from 'vitest';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

const app = buildApp();
let company;
const ids = (people) => people.map((p) => Number(p.employee.id)).sort((a, b) => a - b);
const listIds = (res) => res.body.data.map((row) => row.id).sort((a, b) => a - b);

describe('employee data scope (AC-03)', () => {
  beforeAll(async () => {
    await resetData();
    company = await createCompany();
  });

  it('Admin sees everyone', async () => {
    const session = await signIn(app, { user: company.admin.user });
    const res = await session.agent.get('/api/v1/employees?limit=100');
    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(7);
  });

  it('Manager sees self + direct and indirect reports only', async () => {
    const { manager, report, subManager, indirect } = company;
    const session = await signIn(app, { user: manager.user });

    const list = await session.agent.get('/api/v1/employees?limit=100');
    expect(listIds(list)).toEqual(ids([manager, report, subManager, indirect]));
    expect(list.body.meta.total).toBe(4);

    const options = await session.agent.get('/api/v1/employees/options');
    expect(options.body.data.map((o) => o.id).sort((a, b) => a - b)).toEqual(
      ids([manager, report, subManager, indirect]),
    );

    const tree = await session.agent.get('/api/v1/employees/tree');
    expect(tree.body.data).toHaveLength(4);
    // The manager is the root of their own tree (their boss is outside their scope).
    expect(tree.body.data.find((n) => n.id === Number(manager.employee.id)).managerId).toBeNull();
  });

  it('Manager gets 404 for peers, their team and the Admin — even with a guessed ID', async () => {
    const session = await signIn(app, { user: company.manager.user });
    for (const outsider of [company.peerManager, company.peerReport, company.admin]) {
      const res = await session.agent.get(`/api/v1/employees/${outsider.employee.id}`);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
    const indirect = await session.agent.get(`/api/v1/employees/${company.indirect.employee.id}`);
    expect(indirect.status).toBe(200);
  });

  it('Manager search cannot find people outside their tree', async () => {
    const session = await signIn(app, { user: company.manager.user });
    const res = await session.agent.get(`/api/v1/employees?q=${encodeURIComponent(company.peerReport.user.email)}`);
    expect(res.body.data).toEqual([]);
  });

  it('Employee sees only themselves and cannot open the tree', async () => {
    const session = await signIn(app, { user: company.report.user });
    const list = await session.agent.get('/api/v1/employees');
    expect(listIds(list)).toEqual(ids([company.report]));

    expect((await session.agent.get(`/api/v1/employees/${company.manager.employee.id}`)).status).toBe(404);
    expect((await session.agent.get('/api/v1/employees/tree')).status).toBe(403);
  });

  it('Managers cannot change data, status, manager or policy without a granted permission', async () => {
    const session = await signIn(app, { user: company.manager.user });
    const reportId = company.report.employee.id;
    const attempts = [
      send(session, 'patch', `/api/v1/employees/${reportId}`).send({ jobTitle: 'Boss' }),
      send(session, 'patch', `/api/v1/employees/${reportId}/status`).send({ status: 'INACTIVE' }),
      send(session, 'patch', `/api/v1/employees/${reportId}/manager`).send({ managerEmployeeId: null }),
      send(session, 'patch', `/api/v1/employees/${reportId}/reports-policy`).send({
        dailyRequirementOverride: 'EXEMPT',
      }),
      send(session, 'post', `/api/v1/employees/${reportId}/resend-invite`),
    ];
    for (const res of await Promise.all(attempts)) expect(res.status).toBe(403);
  });

  it('home summary counts only what is in scope', async () => {
    const managerSession = await signIn(app, { user: company.manager.user });
    const res = await managerSession.agent.get('/api/v1/employees/summary');
    expect(res.body.data.counts.active).toBe(4);
    expect(res.body.data.directReports.map((r) => r.id).sort((a, b) => a - b)).toEqual(
      ids([company.report, company.subManager]),
    );
  });
});
