import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, Entity, HrRequestAction, Notification, RequestType, Shift } from '../src/database/models/index.js';
import { localDate, addDays } from '../src/utils/workTime.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 12B — requests, approval steps, delegation, inbox, history and notifications (rows 122–125, 129, 135). */
const app = buildApp();
const today = () => localDate(new Date(), 'Asia/Kolkata');
let c;
let admin;
let oes;
let types;

const hrmsOn = (p) =>
  send(admin, 'put', `/api/v1/employees/${p.employee.id}/module-access`).send({
    tasksEnabled: true,
    hrmsEnabled: true,
  });
const assign = (p) =>
  send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
    entityId: Number(oes.id),
    isPrimary: true,
    effectiveFrom: '2026-01-01',
  });
const ask = (session, body) =>
  send(session, 'post', '/api/v1/hr-requests').send({ entityId: Number(oes.id), reason: 'Device was down', ...body });
const decide = (session, id, body) => send(session, 'post', `/api/v1/hr-requests/${id}/decide`).send(body);

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  for (const p of [c.manager, c.report, c.subManager, c.indirect]) {
    await hrmsOn(p);
    await assign(p);
  }
  types = Object.fromEntries((await RequestType.findAll()).map((t) => [t.code, Number(t.id)]));
});

describe('submitting (rows 122–124)', () => {
  it('checks the details per type, the entity and overlaps; numbers the request; tells the approver', async () => {
    const me = await signIn(app, { user: c.report.user });
    const opts = (await me.agent.get(`/api/v1/hr-requests/form-options?entityId=${oes.id}`)).body.data;
    expect(opts.types.map((t) => t.code)).toContain('REGULARIZATION');
    const yesterday = addDays(today(), -1);
    expect(
      (await ask(me, { requestTypeId: types.REGULARIZATION, fromDate: yesterday, details: {} })).body.error.details[0]
        .field,
    ).toBe('details.inTime');
    expect(
      (await ask(me, { requestTypeId: types.OVERTIME, fromDate: addDays(today(), 2), details: { minutes: 60 } })).body
        .error.details[0].field,
    ).toBe('fromDate');

    const reg = await ask(me, {
      requestTypeId: types.REGULARIZATION,
      fromDate: yesterday,
      details: { inTime: '09:05', outTime: '17:30' },
    });
    expect(reg.status).toBe(201);
    expect(reg.body.data).toMatchObject({ requestNo: expect.stringMatching(/^RQ-\d{6}$/), status: 'PENDING' });
    const again = await ask(me, {
      requestTypeId: types.REGULARIZATION,
      fromDate: yesterday,
      details: { outTime: '18:00' },
    });
    expect(again.body.error.details[0].message).toContain(reg.body.data.requestNo);

    // The reporting manager is told (no steps set up = default).
    expect(
      await Notification.count({ where: { recipientUserId: c.manager.user.id, eventCode: 'HR_REQUEST_WAITING' } }),
    ).toBe(1);

    const shift = await Shift.create({
      entityId: oes.id,
      code: 'LATE',
      name: 'Late shift',
      startTime: '12:00:00',
      endTime: '20:00:00',
      breakMinutes: 30,
      expectedMinutes: 450,
      minMinutes: 240,
      isOvernight: false,
      status: 'ACTIVE',
    });
    const change = await ask(me, {
      requestTypeId: types.SHIFT_CHANGE,
      fromDate: addDays(today(), 3),
      toDate: addDays(today(), 5),
      details: { shiftId: Number(shift.id) },
    });
    expect(change.status).toBe(201);
    expect(change.body.data.shift.code).toBe('LATE');
  });
});

describe('deciding (rows 125, 126, 129)', () => {
  it('follows the steps; only the current approver decides; never your own; history and outcome notice', async () => {
    await send(admin, 'put', '/api/v1/approval-steps').send({
      entityId: Number(oes.id),
      requestTypeId: types.OVERTIME,
      steps: [{ approverKind: 'REPORTING_MANAGER' }, { approverKind: 'ROLE', approverRoleCode: 'ADMIN' }],
    });
    const me = await signIn(app, { user: c.report.user });
    const manager = await signIn(app, { user: c.manager.user });
    const other = await signIn(app, { user: c.subManager.user });
    const req = (
      await ask(me, { requestTypeId: types.OVERTIME, fromDate: addDays(today(), -1), details: { minutes: 90 } })
    ).body.data;

    expect((await admin.agent.get('/api/v1/my-approvals')).body.data.map((r) => r.id)).not.toContain(req.id);
    expect((await decide(other, req.id, { decision: 'APPROVE' })).status).toBe(404); // not theirs to see
    expect((await manager.agent.get('/api/v1/my-approvals')).body.data.map((r) => r.id)).toContain(req.id);

    const first = await decide(manager, req.id, { decision: 'APPROVE', remark: 'OK from me' });
    expect(first.body.data).toMatchObject({ status: 'PENDING', steps: { current: 2, total: 2 } });
    expect((await decide(manager, req.id, { decision: 'APPROVE' })).status).toBe(403); // step 2 is the Admins'

    expect((await decide(admin, req.id, { decision: 'REJECT' })).body.error.details[0].field).toBe('remark');
    const done = await decide(admin, req.id, { decision: 'APPROVE' });
    expect(done.body.data.status).toBe('APPROVED');
    expect(done.body.data.history.map((h) => h.action)).toEqual(['SUBMITTED', 'APPROVED', 'APPROVED', 'APPLIED']);
    expect(
      await Notification.count({ where: { recipientUserId: c.report.user.id, eventCode: 'HR_REQUEST_DECIDED' } }),
    ).toBe(1);
    expect(await AuditLog.count({ where: { action: 'HR_REQUEST_APPROVED' } })).toBe(2);

    // A manager's own request goes to their manager (the Admin), never to themselves.
    const own = (
      await ask(manager, { requestTypeId: types.COMP_OFF, fromDate: addDays(today(), -2), details: { days: 1 } })
    ).body.data;
    expect((await decide(manager, own.id, { decision: 'APPROVE' })).status).toBe(403);
    expect((await decide(admin, own.id, { decision: 'APPROVE' })).body.data.status).toBe('APPROVED');
  });

  it('a delegate decides for the person who delegated; the person can cancel while pending', async () => {
    const me = await signIn(app, { user: c.report.user });
    const manager = await signIn(app, { user: c.manager.user });
    const peer = await signIn(app, { user: c.peerManager.user });
    await hrmsOn(c.peerManager);
    const general = (await send(admin, 'post', '/api/v1/request-types').send({ code: 'ID-CARD', name: 'ID card' })).body
      .data;
    await send(manager, 'post', '/api/v1/approval-delegations').send({
      delegateEmployeeId: Number(c.peerManager.employee.id),
      fromDate: today(),
      toDate: addDays(today(), 3),
      reason: 'Holiday',
    });
    const req = (await ask(me, { requestTypeId: general.id, fromDate: today(), details: {} })).body.data;
    const peerAgain = await signIn(app, { user: c.peerManager.user });
    const inbox = (await peerAgain.agent.get('/api/v1/my-approvals')).body.data;
    expect(inbox.find((r) => r.id === req.id)?.onBehalfOf).toBe(Number(c.manager.employee.id));
    const done = await decide(peerAgain, req.id, { decision: 'APPROVE' });
    expect(done.body.data.status).toBe('APPROVED');
    const action = await HrRequestAction.findOne({ where: { requestId: req.id, action: 'APPROVED' } });
    expect(Number(action.onBehalfOfEmployeeId)).toBe(Number(c.manager.employee.id));
    expect(peer).toBeTruthy();

    const second = (
      await ask(me, { requestTypeId: types.OVERTIME, fromDate: addDays(today(), -1), details: { minutes: 30 } })
    ).body.data;
    const cancelled = await send(me, 'post', `/api/v1/hr-requests/${second.id}/cancel`).send({ reason: 'Not needed' });
    expect(cancelled.body.data.status).toBe('CANCELLED');
    const mine = (await me.agent.get('/api/v1/my-requests')).body.data;
    expect(mine.map((r) => r.requestNo)).toEqual(expect.arrayContaining([req.requestNo, second.requestNo]));
    // Someone else's request is invisible.
    const indirect = await signIn(app, { user: c.indirect.user });
    expect((await indirect.agent.get(`/api/v1/hr-requests/${req.id}`)).status).toBe(404);
  });
});
