import { beforeAll, describe, expect, it } from 'vitest';
import { sequelize, Employee } from '../src/database/models/index.js';
import { freezeFinishedDays } from '../src/modules/dailyReports/freeze.service.js';
import { addDays, localDate } from '../src/utils/workTime.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/**
 * 5D-3 (D-92, AC-12): for every report and every role, the CSV download has exactly as many rows as the
 * screen's total, so a download never shows more (or less) than the person may see on the screen.
 */
const app = buildApp({ rateLimits: { exports: 1000 } });
const today = () => localDate(new Date(), 'UTC');
const HOUR = 3600000;
let c;
let sessions;

/** Employees may not download by default (D-75); grant it here so their CSV can be compared too. */
async function grantExportToEmployees() {
  await sequelize.query(
    `INSERT IGNORE INTO role_permissions (role_id, permission_id)
     SELECT r.id, p.id FROM roles r, permissions p JOIN resources res ON res.id = p.resource_id
     WHERE r.code = 'EMPLOYEE' AND res.code = 'reports' AND p.action_code = 'export'`,
  );
}

beforeAll(async () => {
  await resetData();
  c = await createCompany();
  await Employee.update({ hiredOn: addDays(today(), -60) }, { where: {} });
  await grantExportToEmployees();
  const admin = await signIn(app, { user: c.admin.user });
  await send(admin, 'put', '/api/v1/admin/work-calendar').send({
    timezone: 'UTC',
    workingWeekdays: [1, 2, 3, 4, 5],
    activeFrom: addDays(today(), -40),
  });
  const project = (await send(admin, 'post', '/api/v1/projects').send({ name: 'Reconcile' })).body.data;
  await send(admin, 'post', `/api/v1/projects/${project.id}/members`).send({ employeeId: c.report.employee.id });
  const report = await signIn(app, { user: c.report.user });
  for (const [person, extra] of [
    [c.report, { projectId: project.id }],
    [c.report, { dueAt: new Date(Date.now() - HOUR).toISOString() }],
    [c.indirect, {}],
    [c.peerReport, { estimatedMinutes: 60 }],
  ]) {
    await send(admin, 'post', '/api/v1/tasks').send({
      title: 'Work',
      assigneeEmployeeId: person.employee.id,
      ...extra,
    });
  }
  await send(report, 'post', `/api/v1/daily-reports/days/${addDays(today(), -1)}/submit`).send({
    entries: [{ workType: 'MEETING', description: 'Planning', minutesSpent: 30 }],
    blockers: 'Waiting',
  });
  await freezeFinishedDays();
  sessions = {
    Admin: admin,
    Manager: await signIn(app, { user: c.manager.user }),
    Employee: await signIn(app, { user: c.report.user }),
  };
});

const range = `period=custom&from=${addDays(today(), -30)}&to=${today()}`;
const REPORTS = [
  '/daily-compliance?period=this_month',
  `/daily-compliance?${range}`,
  `/daily-compliance/days?${range}`,
  `/daily-compliance/days?${range}&group=missing`,
  `/employees?${range}`,
  '/tasks',
  '/tasks?when=any',
  '/tasks?when=any&status=open',
  '/projects?archived=all',
  `/team-capacity?${range}`,
];

describe('CSV rows equal the screen total (D-92, AC-12)', () => {
  for (const role of ['Admin', 'Manager', 'Employee']) {
    it(`for the ${role}, on every report`, async () => {
      const session = sessions[role];
      const reports = [...REPORTS, `/employees/${c.report.employee.id}/tasks?${range}&kind=assigned`];
      if (role === 'Admin') reports.push('/activity');
      for (const path of reports) {
        const screen = await session.agent.get(`/api/v1/reports${path}`);
        expect(screen.status, path).toBe(200);
        const csv = await session.agent.get(`/api/v1/reports${path}${path.includes('?') ? '&' : '?'}format=csv`);
        expect(csv.status, path).toBe(200);
        const rows = csv.text.trim().split('\r\n').length - 1;
        expect(rows, `${role} ${path}`).toBe(screen.body.meta.total);
      }
    });
  }

  it('scope makes the totals smaller for smaller roles', async () => {
    const total = async (role) => (await sessions[role].agent.get(`/api/v1/reports/tasks?when=any`)).body.meta.total;
    const [admin, manager, employee] = [await total('Admin'), await total('Manager'), await total('Employee')];
    expect(admin).toBe(4);
    expect(manager).toBe(3); // not the peer team's task
    expect(employee).toBe(2); // only their own
  });
});
