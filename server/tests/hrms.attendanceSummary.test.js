import ExcelJS from 'exceljs';
import { beforeEach, describe, expect, it } from 'vitest';
import { AttendanceDay, Entity, EntityHoliday } from '../src/database/models/index.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Enhancement stage 1: attendance summary and detailed daily reports (admin and employee). */
const app = buildApp();
let c;
let admin;
let oes;
let ospl;

const binary = (request) =>
  request.buffer(true).parse((res, cb) => {
    const chunks = [];
    res.on('data', (d) => chunks.push(d));
    res.on('end', () => cb(null, Buffer.concat(chunks)));
  });

const day = (employee, entity, date, statusCode, extra = {}) =>
  AttendanceDay.create({
    employeeId: employee.id,
    entityId: entity.id,
    attendanceDate: date,
    statusCode,
    ruleSnapshotJson: {},
    calculatedAt: new Date(),
    ...extra,
  });

const summaryUrl = (q) => `/api/v1/attendance/reports/summary?${new URLSearchParams(q)}`;
const dailyUrl = (q) => `/api/v1/attendance/reports/daily?${new URLSearchParams(q)}`;

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  ospl = await Entity.findOne({ where: { code: 'OSPL' } });
  for (const p of [c.manager, c.report]) {
    await send(admin, 'put', `/api/v1/employees/${p.employee.id}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });
    await send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-10-11',
    });
  }
  const e = c.report.employee;
  // 11–31 Oct 2026 = 21 counted days for the report person.
  await day(e, oes, '2026-10-12', 'PRESENT', {
    workedMinutes: 480,
    effectiveInAt: new Date('2026-10-12T03:30:00Z'),
    effectiveOutAt: new Date('2026-10-12T12:30:00Z'),
  });
  await day(e, oes, '2026-10-13', 'HALF_DAY', { workedMinutes: 240, shortMinutes: 240 });
  await day(e, oes, '2026-10-14', 'MISSING_PUNCH');
  await day(e, oes, '2026-10-15', 'LEAVE', { payableUnits: 1 });
  await day(e, oes, '2026-10-16', 'WEEK_OFF');
  await EntityHoliday.create({ entityId: oes.id, holidayDate: '2026-10-17', name: 'Test holiday' });
  // A day in another entity never counts here.
  await day(e, ospl, '2026-10-20', 'PRESENT', { workedMinutes: 480 });
});

describe('admin attendance summary', () => {
  it('counts working, present, absent, leave and to-review days from the stored results', async () => {
    const res = await admin.agent.get(summaryUrl({ entityId: oes.id, year: 2026, month: 10 }));
    expect(res.status).toBe(200);
    const group = res.body.data.groups.find((g) => g.employee.id === Number(c.report.employee.id));
    expect(group.rows).toHaveLength(1);
    expect(group.rows[0]).toMatchObject({
      month: '2026-10',
      monthName: 'October',
      year: 2026,
      workingDays: 19,
      present: 1.5,
      absent: 15.5,
      leave: 1,
      review: 1,
      missedMinutes: 240,
    });
    // Approved leave is never absence; working = present + absent + leave + to review.
    const r = group.rows[0];
    expect(r.present + r.absent + r.leave + r.review).toBe(r.workingDays);
    expect(res.body.data.entity.code).toBe('OES');
    expect(res.body.data.groups.every((g) => g.rows.every((row) => !('entity' in row)))).toBe(true);
  });

  it('groups by month with subtotals; the grand total covers every page', async () => {
    const byMonth = (await admin.agent.get(summaryUrl({ entityId: oes.id, year: 2026, month: 10, groupBy: 'month' })))
      .body.data;
    expect(byMonth.groups).toHaveLength(1);
    expect(byMonth.groups[0]).toMatchObject({ month: '2026-10', label: 'October 2026' });
    expect(byMonth.groups[0].rows).toHaveLength(2);
    expect(byMonth.groups[0].subtotal.workingDays).toBe(byMonth.grandTotal.workingDays);

    const pagedRes = await admin.agent.get(summaryUrl({ entityId: oes.id, year: 2026, month: 10, pageSize: 1 }));
    const pagedMeta = pagedRes.body.meta;
    const paged = pagedRes.body.data;
    expect(pagedMeta).toMatchObject({ page: 1, pageSize: 1, total: 2 });
    expect(paged.groups).toHaveLength(1);
    expect(paged.grandTotal.workingDays).toBe(byMonth.grandTotal.workingDays);

    const year = (await admin.agent.get(summaryUrl({ entityId: oes.id, year: 2026 }))).body.data;
    const months = year.groups[0].rows.map((r) => r.month);
    expect(months[0]).toBe('2026-10');
    expect([...months].sort()).toEqual(months);
    const sum = year.groups.reduce((s, g) => s + g.subtotal.absent, 0);
    expect(sum).toBe(year.grandTotal.absent);
  });

  it('requires exactly one permitted entity and an employee of that entity', async () => {
    expect((await admin.agent.get('/api/v1/attendance/reports/summary?year=2026')).status).toBe(400);
    expect(
      (await admin.agent.get(`/api/v1/attendance/reports/summary?year=2026&entityId=${oes.id}&entityId=${ospl.id}`))
        .status,
    ).toBe(400);
    expect((await admin.agent.get(summaryUrl({ entityId: 999999, year: 2026 }))).status).toBe(404);
    expect(
      (await admin.agent.get(summaryUrl({ entityId: oes.id, year: 2026, employeeId: c.peerManager.employee.id })))
        .status,
    ).toBe(404);
    const one = (
      await admin.agent.get(summaryUrl({ entityId: oes.id, year: 2026, month: 10, employeeId: c.report.employee.id }))
    ).body.data;
    expect(one.groups).toHaveLength(1);

    const list = (await admin.agent.get(`/api/v1/attendance/reports/employees?entityId=${oes.id}&year=2026`)).body.data;
    expect(list.map((e) => e.id).sort()).toEqual([Number(c.manager.employee.id), Number(c.report.employee.id)].sort());
  });

  it('exports one entity to Excel (entity in the heading, not a column) and PDF', async () => {
    const xlsx = await binary(admin.agent.get(summaryUrl({ entityId: oes.id, year: 2026, month: 10, format: 'xlsx' })));
    expect(xlsx.status).toBe(200);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(xlsx.body);
    const sheet = book.worksheets[0];
    expect(String(sheet.getRow(1).getCell(1).value)).toContain(oes.name);
    const headers = sheet.getRow(4).values.filter(Boolean);
    expect(headers).toContain('Working days');
    expect(headers.some((h) => /entity/i.test(h))).toBe(false);
    const cells = [];
    sheet.eachRow((row) => cells.push(...row.values.filter((v) => v != null).map(String)));
    expect(cells).toContain('Grand total');

    const pdf = await binary(admin.agent.get(summaryUrl({ entityId: oes.id, year: 2026, month: 10, format: 'pdf' })));
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.body.subarray(0, 4).toString()).toBe('%PDF');
  });
});

describe('admin detailed daily', () => {
  it('lists every counted day in order with times, hours, missed minutes and totals', async () => {
    const res = await admin.agent.get(dailyUrl({ entityId: oes.id, year: 2026, month: 10 }));
    expect(res.status).toBe(200);
    const group = res.body.data.groups.find((g) => g.employee.id === Number(c.report.employee.id));
    const rows = group.months[0].rows;
    expect(rows).toHaveLength(21);
    expect(rows[0]).toMatchObject({ sr: 1, date: '2026-10-11', statusCode: 'ABSENT', calculated: false });
    expect(rows[1]).toMatchObject({ date: '2026-10-12', statusCode: 'PRESENT', totalHours: '8:00' });
    expect(rows[1].punchIn).toMatch(/^\d{2}:\d{2}$/);
    expect(rows.find((r) => r.date === '2026-10-17').statusCode).toBe('HOLIDAY');
    expect(rows.find((r) => r.date === '2026-10-20').statusCode).toBe('ABSENT');
    expect(group.total).toMatchObject({ workingDays: 19, present: 1.5, absent: 15.5, missedMinutes: 240 });
    const sum = res.body.data.groups.reduce((s, g) => s + g.total.workingDays, 0);
    expect(res.body.data.grandTotal.workingDays).toBe(sum);

    const xlsx = await binary(admin.agent.get(dailyUrl({ entityId: oes.id, year: 2026, month: 10, format: 'xlsx' })));
    expect(xlsx.status).toBe(200);
  });
});

describe('employee own reports', () => {
  it('shows only own records, with no entity or employee filter', async () => {
    const me = await signIn(app, { user: c.report.user });
    const res = await me.agent.get('/api/v1/me/attendance-reports/summary?year=2026&month=10');
    expect(res.status).toBe(200);
    expect(res.body.data.sections).toHaveLength(1);
    const rows = res.body.data.sections[0].groups.flatMap((g) => g.rows);
    expect(rows.every((r) => r.employeeId === Number(c.report.employee.id))).toBe(true);
    expect(rows[0]).toMatchObject({ workingDays: 19, absent: 15.5 });

    // Tampering: another person's id or an entity is refused, and the admin report is forbidden.
    expect(
      (await me.agent.get(`/api/v1/me/attendance-reports/summary?year=2026&employeeId=${c.manager.employee.id}`))
        .status,
    ).toBe(400);
    expect((await me.agent.get(`/api/v1/me/attendance-reports/daily?year=2026&entityId=${oes.id}`)).status).toBe(400);
    expect((await me.agent.get(summaryUrl({ entityId: oes.id, year: 2026 }))).status).toBe(403);

    const daily = (await me.agent.get('/api/v1/me/attendance-reports/daily?year=2026&month=10')).body.data;
    expect(daily.sections[0].group.employee.id).toBe(Number(c.report.employee.id));
    const pdf = await binary(me.agent.get('/api/v1/me/attendance-reports/daily?year=2026&month=10&format=pdf'));
    expect(pdf.body.subarray(0, 4).toString()).toBe('%PDF');
  });
});
