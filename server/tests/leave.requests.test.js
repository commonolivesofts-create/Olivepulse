import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, Entity, LeaveLedgerEntry } from '../src/database/models/index.js';
import { ORIGIN, buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 8C — apply, approve / reject, cancel, balance reservation, overlap, attachments (rows 117–119, 134). */
const app = buildApp();
let c;
let admin;
let oes;
let casual;
let employee;
let manager;

// 2026-12-07 is a Monday; Sunday is the weekly off of the Day shift.
const APPLY = { fromDate: '2026-12-07', toDate: '2026-12-08', reason: 'Family function' };
const apply = (session, body) =>
  send(session, 'post', '/api/v1/leave/requests').send({
    entityId: Number(oes.id),
    leaveTypeId: casual.id,
    ...APPLY,
    ...body,
  });
const decide = (session, id, body) => send(session, 'post', `/api/v1/leave/requests/${id}/decide`).send(body);
const balanceOf = async (session) => {
  const res = await session.agent.get(`/api/v1/leave/balances?entityId=${oes.id}&year=2026`);
  return res.body.data.types.find((t) => t.leaveType.id === casual.id).balance;
};

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  await send(admin, 'post', '/api/v1/shifts').send({
    entityId: Number(oes.id),
    code: 'DAY',
    name: 'Day',
    startTime: '09:00',
    endTime: '17:30',
    breakMinutes: 30,
    minMinutes: 420,
    weekdays: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ weekdayIso: d, isWeekOff: d === 7 })),
  });
  casual = (
    await send(admin, 'post', '/api/v1/leave/types').send({ entityId: Number(oes.id), code: 'CL', name: 'Casual' })
  ).body.data;
  for (const p of [c.report, c.manager, c.peerReport]) {
    await send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
    await send(admin, 'put', `/api/v1/employees/${p.employee.id}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });
    await send(admin, 'post', '/api/v1/leave/balances/opening').send({
      leaveTypeId: casual.id,
      employeeId: Number(p.employee.id),
      year: 2026,
      units: 3,
      reason: 'Opening',
    });
  }
  employee = await signIn(app, { user: c.report.user });
  manager = await signIn(app, { user: c.manager.user });
});

describe('applying (rows 117, 134)', () => {
  it('previews days from the schedule, skipping the weekly off', async () => {
    const res = await send(employee, 'post', '/api/v1/leave/requests/preview').send({
      entityId: Number(oes.id),
      leaveTypeId: casual.id,
      fromDate: '2026-12-05',
      toDate: '2026-12-07',
      toPart: 'FIRST_HALF',
    });
    expect(res.body.data).toMatchObject({ units: 1.5, available: 3, enough: true, isPaid: true });
    expect(res.body.data.days.map((d) => [d.date, d.units])).toEqual([
      ['2026-12-05', 1],
      ['2026-12-06', 0], // Sunday
      ['2026-12-07', 0.5],
    ]);
  });

  it('reserves the units while pending; refuses overlap and too little balance', async () => {
    const first = await apply(employee, {});
    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({
      requestNo: expect.stringMatching(/^LV-\d{6}$/),
      status: 'PENDING',
      units: 2,
    });
    expect((await apply(employee, { fromDate: '2026-12-08', toDate: '2026-12-08' })).body.error.code).toBe(
      'LEAVE_OVERLAP',
    );
    // Second half of a day whose first half is free is fine, but 3 − 2 pending = 1 left.
    const more = await apply(employee, { fromDate: '2026-12-09', toDate: '2026-12-10' });
    expect(more.body.error.code).toBe('INSUFFICIENT_BALANCE');
    expect((await apply(employee, { fromDate: '2026-12-09', toDate: '2026-12-09' })).status).toBe(201);
    expect(await AuditLog.count({ where: { action: 'LEAVE_APPLIED' } })).toBe(2);
  });

  it('half days follow the leave type; a leave cannot cross the year', async () => {
    await send(admin, 'patch', `/api/v1/leave/types/${casual.id}`).send({ allowsHalfDay: false });
    expect((await apply(employee, { toPart: 'FIRST_HALF' })).status).toBe(400);
    expect((await apply(employee, { toDate: '2027-01-02' })).body.error.details[0].field).toBe('toDate');
  });
});

describe('deciding (row 118)', () => {
  it('the reporting manager approves: a USE entry; never their own leave', async () => {
    const { id } = (await apply(employee, {})).body.data;
    const inbox = await manager.agent.get(`/api/v1/leave/requests/approvals?entityId=${oes.id}`);
    expect(inbox.body.data.map((r) => r.id)).toEqual([id]);

    const ok = await decide(manager, id, { decision: 'APPROVE' });
    expect(ok.body.data).toMatchObject({ status: 'APPROVED', can: { decide: false } });
    expect(await LeaveLedgerEntry.count({ where: { entryType: 'USE', leaveRequestId: id } })).toBe(1);
    expect(await balanceOf(employee)).toBe(1);

    const own = (await apply(manager, {})).body.data;
    expect((await decide(manager, own.id, { decision: 'APPROVE' })).status).toBe(403);
  });

  it('another manager cannot decide; HR with approve all can; rejecting needs a remark and frees the days', async () => {
    const { id } = (await apply(employee, {})).body.data;
    await send(admin, 'put', `/api/v1/employees/${c.peerManager.employee.id}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });
    const peer = await signIn(app, { user: c.peerManager.user });
    expect((await decide(peer, id, { decision: 'APPROVE' })).status).toBe(404);
    expect((await decide(admin, id, { decision: 'REJECT' })).status).toBe(400);
    const rejected = await decide(admin, id, { decision: 'REJECT', remark: 'Exams that week' });
    expect(rejected.body.data.status).toBe('REJECTED');
    expect((await apply(employee, {})).status).toBe(201); // the same days can be asked again
  });
});

describe('cancelling (row 119)', () => {
  it('approved leave cancelled by HR gives the days back with a reversal', async () => {
    const { id } = (await apply(employee, {})).body.data;
    await decide(manager, id, { decision: 'APPROVE' });
    const res = await send(admin, 'post', `/api/v1/leave/requests/${id}/cancel`).send({ reason: 'Function postponed' });
    expect(res.body.data.status).toBe('CANCELLED');
    expect(res.body.data.history.map((h) => h.toStatus)).toEqual(['PENDING', 'APPROVED', 'CANCELLED']);
    expect(await balanceOf(employee)).toBe(3);
  });

  it('the applicant cancels own pending leave, but not leave that has started', async () => {
    const pending = (await apply(employee, {})).body.data;
    expect(
      (await send(employee, 'post', `/api/v1/leave/requests/${pending.id}/cancel`).send({ reason: 'Not needed' }))
        .status,
    ).toBe(200);
    const past = (await apply(employee, { fromDate: '2026-01-05', toDate: '2026-01-05' })).body.data;
    await decide(manager, past.id, { decision: 'APPROVE' });
    const res = await send(employee, 'post', `/api/v1/leave/requests/${past.id}/cancel`).send({ reason: 'Oops' });
    expect(res.status).toBe(403);
  });
});

describe('attachments and visibility', () => {
  it('the applicant attaches a checked file while pending; another employee cannot see the request', async () => {
    const { id } = (await apply(employee, {})).body.data;
    const res = await employee.agent
      .post(`/api/v1/leave/requests/${id}/attachments`)
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', employee.csrfToken)
      .attach('file', Buffer.from('Medical certificate text'), 'certificate.txt');
    expect(res.status).toBe(201);
    expect(res.body.data.attachments).toHaveLength(1);
    const fake = await employee.agent
      .post(`/api/v1/leave/requests/${id}/attachments`)
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', employee.csrfToken)
      .attach('file', Buffer.from('not a pdf'), 'certificate.pdf');
    expect(fake.status).toBe(400);

    const other = await signIn(app, { user: c.peerReport.user });
    expect((await other.agent.get(`/api/v1/leave/requests/${id}`)).status).toBe(404);
  });
});
