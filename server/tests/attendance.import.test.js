import ExcelJS from 'exceljs';
import { beforeEach, describe, expect, it } from 'vitest';
import { AttendanceDay, AttendancePunch, AuditLog, Entity } from '../src/database/models/index.js';
import { readDate, readTime } from '../src/modules/hrms/attendanceImport.service.js';
import { ORIGIN, buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 7E — Excel attendance import (rows 103–106). */
const app = buildApp();
let c;
let admin;
let oes;

async function workbook(rows) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Attendance');
  sheet.addRow(['Employee code', 'Date', 'In', 'Out', 'Out next day', 'Reason']);
  rows.forEach((r) => sheet.addRow(r));
  return Buffer.from(await book.xlsx.writeBuffer());
}
const upload = async (rows, { reason = 'Device was down', name = 'att.xlsx', buffer } = {}) =>
  admin.agent
    .post(`/api/v1/attendance-imports?entityId=${oes.id}&reason=${encodeURIComponent(reason)}`)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', admin.csrfToken)
    .attach('file', buffer ?? (await workbook(rows)), name);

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
  await send(admin, 'post', '/api/v1/attendance-policies').send({
    entityId: Number(oes.id),
    name: 'Standard',
    method: 'FIRST_LAST',
    effectiveFrom: '2026-01-01',
  });
  for (const p of [c.report, c.manager]) {
    await send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
  }
});

describe('reading cells', () => {
  it('accepts text, typed dates and Excel times', () => {
    expect(readDate('2026-11-2')).toBe('2026-11-02');
    expect(readDate(new Date(Date.UTC(2026, 10, 2)))).toBe('2026-11-02');
    expect(readDate('02/11/2026')).toBeNull();
    expect(readTime('9:05')).toBe('09:05');
    expect(readTime(0.375)).toBe('09:00');
    expect(readTime(new Date(Date.UTC(1899, 11, 30, 17, 30)))).toBe('17:30');
    expect(readTime('25:00')).toBeNull();
  });
});

describe('template (row 103)', () => {
  it('has the attendance sheet, the help and the people of the entity', async () => {
    const res = await admin.agent
      .get(`/api/v1/attendance-imports/template?entityId=${oes.id}`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks = [];
        r.on('data', (d) => chunks.push(d));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(res.body);
    expect(book.worksheets.map((s) => s.name)).toEqual(['Attendance', 'How to fill', 'People']);
    const codes = [];
    book.getWorksheet('People').eachRow((row, n) => n > 1 && codes.push(row.getCell(1).value));
    expect(codes.sort()).toEqual([c.manager.employee.employeeCode, c.report.employee.employeeCode].sort());
  });
});

describe('upload, submit, approve (rows 104–106)', () => {
  const R = () => c.report.employee.employeeCode;
  const M = () => c.manager.employee.employeeCode;

  it('checks every row and applies nothing before approval', async () => {
    // A day that already has attendance.
    await send(admin, 'put', '/api/v1/attendance/day/punches').send({
      entityId: Number(oes.id),
      employeeId: Number(c.manager.employee.id),
      date: '2026-11-03',
      punches: [{ time: '09:00', type: 'IN' }],
      reason: 'Entered by hand',
    });
    const res = await upload([
      [R(), '2026-11-02', '09:10', '17:30', '', 'Device down'],
      [R(), '2026-11-02', '09:00', '17:00', '', ''], // same person and date again
      [M(), '2026-11-03', '09:00', '17:30', '', ''], // already has attendance
      ['NOPE-1', '2026-11-02', '09:00', '17:30', '', ''],
      [R(), '2099-01-01', '09:00', '17:30', '', ''],
      [R(), '2026-11-04', '18:00', '09:00', '', ''], // out before in without "next day"
      [R(), '2026-11-05', '22:00', '06:00', 'Y', 'Night duty'],
      [c.indirect.employee.employeeCode, '2026-11-02', '09:00', '17:30', '', ''], // not in OES
    ]);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      status: 'VALIDATED',
      totals: { total: 8, valid: 2, invalid: 4, duplicate: 1, conflict: 1 },
    });
    expect(res.body.data.rows.map((r) => r.result)).toEqual([
      'VALID',
      'DUPLICATE',
      'CONFLICT',
      'INVALID',
      'INVALID',
      'INVALID',
      'VALID',
      'INVALID',
    ]);
    expect(await AttendancePunch.count({ where: { source: 'IMPORT' } })).toBe(0);
    expect(await AuditLog.count({ where: { action: 'ATTENDANCE_IMPORT_UPLOADED' } })).toBe(1);
  });

  it('approving applies valid rows through the calculation; rejecting needs a remark', async () => {
    const res = await upload([
      [R(), '2026-11-02', '09:10', '17:30', '', 'Device down'],
      [R(), '2026-11-05', '22:00', '06:00', 'Y', ''],
    ]);
    const id = res.body.data.id;
    expect(
      (await send(admin, 'post', `/api/v1/attendance-imports/${id}/decide`).send({ decision: 'APPROVE' })).status,
    ).toBe(409); // not submitted yet
    expect((await send(admin, 'post', `/api/v1/attendance-imports/${id}/submit`)).body.data.status).toBe('SUBMITTED');
    expect(
      (await send(admin, 'post', `/api/v1/attendance-imports/${id}/decide`).send({ decision: 'REJECT' })).status,
    ).toBe(400);

    const approved = await send(admin, 'post', `/api/v1/attendance-imports/${id}/decide`).send({ decision: 'APPROVE' });
    expect(approved.body.data.status).toBe('APPLIED');
    expect(approved.body.data.rows.map((r) => r.result)).toEqual(['APPLIED', 'APPLIED']);
    const day = await AttendanceDay.findOne({
      where: { employeeId: c.report.employee.id, attendanceDate: '2026-11-02' },
    });
    expect(day).toMatchObject({ statusCode: 'PRESENT', lateMinutes: 10, hasManualOverride: true });
    expect(await AttendancePunch.count({ where: { source: 'IMPORT' } })).toBe(4);

    const detail = await admin.agent.get(
      `/api/v1/attendance/day?entityId=${oes.id}&employeeId=${c.report.employee.id}&date=2026-11-02`,
    );
    expect(detail.body.data.revisions[0].reason).toMatch(/^Excel import #\d+: Device down$/);
  });

  it('refuses files that are not Excel, and a manager by default', async () => {
    const res = await upload([], { buffer: Buffer.from('a,b'), name: 'att.csv' });
    expect(res.body.error.code).toBe('FILE_INVALID');
    const fake = await upload([], { buffer: Buffer.from('not a zip'), name: 'att.xlsx' });
    expect(fake.body.error.code).toBe('FILE_INVALID');
    const empty = await upload([]);
    expect(empty.body.error.code).toBe('FILE_EMPTY');

    const manager = await signIn(app, { user: c.manager.user });
    expect((await manager.agent.get(`/api/v1/attendance-imports?entityId=${oes.id}`)).status).toBe(403);
  });
});
