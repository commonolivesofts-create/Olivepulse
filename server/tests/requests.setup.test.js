import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, Entity, RequestType } from '../src/database/models/index.js';
import { activeDelegatorsFor } from '../src/modules/requests/requestSetup.service.js';
import { localDate, addDays } from '../src/utils/workTime.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 12A — request types, approval steps and delegation (rows 21, 126, 128). */
const app = buildApp();
const today = () => localDate(new Date(), 'Asia/Kolkata');
let c;
let admin;
let oes;

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
});

describe('request types (row 21)', () => {
  it('four built-in types are seeded; built-in codes are fixed; new types are general', async () => {
    const list = (await admin.agent.get('/api/v1/request-types')).body.data;
    expect(list.map((t) => t.code).sort()).toEqual(['COMP_OFF', 'OVERTIME', 'REGULARIZATION', 'SHIFT_CHANGE']);
    const ot = list.find((t) => t.code === 'OVERTIME');
    const rename = await send(admin, 'patch', `/api/v1/request-types/${ot.id}`).send({ code: 'OT' });
    expect(rename.body.error.details[0].field).toBe('code');
    expect((await send(admin, 'patch', `/api/v1/request-types/${ot.id}`).send({ name: 'Extra hours' })).status).toBe(
      200,
    );

    const created = await send(admin, 'post', '/api/v1/request-types').send({ code: 'id-card', name: 'ID card' });
    expect(created.body.data).toMatchObject({ code: 'ID-CARD', kind: 'GENERAL', isSystem: false });
    const dup = await send(admin, 'post', '/api/v1/request-types').send({ code: 'ID-CARD', name: 'Again' });
    expect(dup.status).toBe(400);
  });
});

describe('approval steps (row 126)', () => {
  it('no steps = the reporting manager; steps are saved in order; only Managers or Admins can approve', async () => {
    const type = await RequestType.findOne({ where: { code: 'REGULARIZATION' } });
    const url = `/api/v1/approval-steps?entityId=${oes.id}&requestTypeId=${type.id}`;
    expect((await admin.agent.get(url)).body.data).toMatchObject({ usesDefault: true, steps: [] });

    const bad = await send(admin, 'put', '/api/v1/approval-steps').send({
      entityId: Number(oes.id),
      requestTypeId: Number(type.id),
      steps: [{ approverKind: 'EMPLOYEE', approverEmployeeId: Number(c.report.employee.id) }],
    });
    expect(bad.body.error.details[0].field).toBe('steps.0.approverEmployeeId');

    const saved = await send(admin, 'put', '/api/v1/approval-steps').send({
      entityId: Number(oes.id),
      requestTypeId: Number(type.id),
      steps: [
        { approverKind: 'REPORTING_MANAGER' },
        { approverKind: 'ROLE', approverRoleCode: 'admin' },
        { approverKind: 'EMPLOYEE', approverEmployeeId: Number(c.manager.employee.id) },
      ],
    });
    expect(saved.status).toBe(200);
    expect(saved.body.data.steps.map((s) => [s.stepOrder, s.approverKind])).toEqual([
      [1, 'REPORTING_MANAGER'],
      [2, 'ROLE'],
      [3, 'EMPLOYEE'],
    ]);
    expect(saved.body.data.steps[1].approverRoleCode).toBe('ADMIN');
    expect(await AuditLog.count({ where: { action: 'APPROVAL_STEPS_SAVED' } })).toBe(1);

    const cleared = await send(admin, 'put', '/api/v1/approval-steps').send({
      entityId: Number(oes.id),
      requestTypeId: Number(type.id),
      steps: [],
    });
    expect(cleared.body.data.usesDefault).toBe(true);
  });
});

describe('delegation (row 128)', () => {
  it('a manager delegates their own approvals for a period; it can be revoked', async () => {
    await send(admin, 'put', `/api/v1/employees/${c.manager.employee.id}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });
    const manager = await signIn(app, { user: c.manager.user });
    const candidates = (await manager.agent.get('/api/v1/approval-delegations/candidates')).body.data;
    expect(candidates.map((p) => p.id)).toContain(Number(c.admin.employee.id)); // outside the manager's own team
    expect(candidates.map((p) => p.id)).not.toContain(Number(c.report.employee.id));
    const body = {
      delegateEmployeeId: Number(c.admin.employee.id),
      fromDate: today(),
      toDate: addDays(today(), 5),
      reason: 'On holiday',
    };

    const toEmployee = await send(manager, 'post', '/api/v1/approval-delegations').send({
      ...body,
      delegateEmployeeId: Number(c.report.employee.id),
    });
    expect(toEmployee.body.error.details[0].field).toBe('delegateEmployeeId');
    const forOther = await send(manager, 'post', '/api/v1/approval-delegations').send({
      ...body,
      delegatorEmployeeId: Number(c.admin.employee.id),
      delegateEmployeeId: Number(c.manager.employee.id),
    });
    expect(forOther.status).toBe(403);

    const made = await send(manager, 'post', '/api/v1/approval-delegations').send(body);
    expect(made.status).toBe(201);
    expect(made.body.data.state).toBe('ACTIVE');
    expect(await activeDelegatorsFor(c.admin.employee.id, null)).toEqual([Number(c.manager.employee.id)]);

    const revoked = await send(manager, 'post', `/api/v1/approval-delegations/${made.body.data.id}/revoke`);
    expect(revoked.body.data.state).toBe('REVOKED');
    expect(await activeDelegatorsFor(c.admin.employee.id, null)).toEqual([]);
  });
});
