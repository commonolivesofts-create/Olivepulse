import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog } from '../src/database/models/index.js';
import { localDate, addDays } from '../src/utils/workTime.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 11C — employee documents (rows 35, 36). */
const app = buildApp();
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');
const today = () => localDate(new Date(), 'Asia/Kolkata');
let c;
let admin;
let me;
let t;

const upload = (session, employeeId, fields, name = 'doc.pdf') => {
  let r = send(session, 'post', `/api/v1/employees/${employeeId}/documents`);
  for (const [k, v] of Object.entries(fields)) r = r.field(k, String(v));
  return r.attach('file', PDF, name);
};
const list = async (session, employeeId) => (await session.agent.get(`/api/v1/employees/${employeeId}/documents`)).body;
const group = (data, code) => data.groups.find((g) => g.type.code === code);

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  const type = async (body) => (await send(admin, 'post', '/api/v1/org/document-types').send(body)).body.data;
  t = {
    pan: await type({ code: 'PAN', name: 'PAN card', hrOnly: true, required: true }),
    passport: await type({ code: 'PASS', name: 'Passport', hrOnly: false, hasExpiry: true, employeeCanUpload: true }),
    degree: await type({ code: 'DEG', name: 'Degree', hrOnly: false, employeeCanUpload: true, required: true }),
  };
  await send(admin, 'put', `/api/v1/employees/${c.report.employee.id}/module-access`).send({
    tasksEnabled: true,
    hrmsEnabled: true,
  });
  me = await signIn(app, { user: c.report.user });
});

describe('document centre (row 35)', () => {
  it('HR uploads; HR-only documents stay hidden from the person; required documents are listed as missing', async () => {
    const id = c.report.employee.id;
    expect((await upload(admin, id, { documentTypeId: t.passport.id })).body.error.details[0].field).toBe('expiryDate');
    const pan = await upload(admin, id, { documentTypeId: t.pan.id, visibility: 'EMPLOYEE' }, 'pan.pdf');
    expect(pan.status).toBe(201);
    const passport = await upload(admin, id, {
      documentTypeId: t.passport.id,
      issueDate: '2020-01-01',
      expiryDate: addDays(today(), 10),
    });
    expect(passport.status).toBe(201);

    const hr = (await list(admin, id)).data;
    expect(group(hr, 'PAN').current[0]).toMatchObject({ visibility: 'HR_ONLY', reviewStatus: 'APPROVED' }); // type wins
    expect(group(hr, 'PASS').current[0].expiryState).toBe('EXPIRING');
    expect(hr.missingRequired.map((x) => x.code)).toEqual(['DEG']);

    const mine = (await list(me, id)).data;
    expect(group(mine, 'PAN')).toBeUndefined();
    expect(group(mine, 'PASS').current).toHaveLength(1);
    expect((await me.agent.get(`/api/v1/employee-documents/${pan.body.data.id}/file`)).status).toBe(404);
    const file = await me.agent.get(`/api/v1/employee-documents/${passport.body.data.id}/file`);
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('application/pdf');

    // Someone else's documents are not visible.
    expect((await me.agent.get(`/api/v1/employees/${c.indirect.employee.id}/documents`)).status).toBe(404);

    const expiring = (await admin.agent.get('/api/v1/employee-documents/expiring')).body.data;
    expect(expiring.map((d) => d.documentType.code)).toEqual(['PASS']);
  });
});

describe('self upload, review and versions (row 36)', () => {
  it('the person uploads allowed types for review; HR approves or rejects; a new version replaces the old one', async () => {
    const id = c.report.employee.id;
    expect((await upload(me, id, { documentTypeId: t.pan.id })).body.error.details[0].field).toBe('documentTypeId');
    const degree = await upload(me, id, { documentTypeId: t.degree.id, title: 'B.Sc.' });
    expect(degree.status).toBe(201);
    expect(degree.body.data.reviewStatus).toBe('PENDING');
    expect(group((await list(admin, id)).data, 'DEG').current).toHaveLength(0);

    const reject = send(admin, 'post', `/api/v1/employee-documents/${degree.body.data.id}/review`);
    expect((await reject.send({ decision: 'REJECT' })).status).toBe(400); // needs a reason
    const approved = await send(admin, 'post', `/api/v1/employee-documents/${degree.body.data.id}/review`).send({
      decision: 'APPROVE',
    });
    expect(group(approved.body.data, 'DEG').current).toHaveLength(1);
    // Approved: the person can no longer remove it.
    const remove = send(me, 'delete', `/api/v1/employee-documents/${degree.body.data.id}`);
    expect((await remove.send({ reason: 'Wrong file' })).status).toBe(403);

    const v2 = await upload(admin, id, { documentTypeId: t.degree.id, replacesDocumentId: degree.body.data.id });
    expect(v2.status).toBe(201);
    const deg = group(v2.body.data, 'DEG');
    expect(deg.current.map((d) => d.id)).toEqual([v2.body.data.id]);
    expect(deg.history[0]).toMatchObject({ id: degree.body.data.id, superseded: true });
    const wrongType = await upload(admin, id, { documentTypeId: t.passport.id, expiryDate: '2030-01-01', replacesDocumentId: v2.body.data.id });
    expect(wrongType.body.error.details[0].field).toBe('replacesDocumentId');

    const removed = await send(admin, 'delete', `/api/v1/employee-documents/${v2.body.data.id}`).send({ reason: 'Duplicate' });
    expect(removed.status).toBe(200);
    expect(await AuditLog.count({ where: { action: 'EMPLOYEE_DOCUMENT_REMOVED' } })).toBe(1);
    // The manager without the documents permission sees nothing.
    const manager = await signIn(app, { user: c.manager.user });
    expect((await manager.agent.get(`/api/v1/employees/${id}/documents`)).status).toBe(403);
  });
});
