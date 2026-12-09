import { beforeEach, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import {
  AttendanceDay,
  AttendancePunch,
  Entity,
  EntityHoliday,
  EmploymentStatus,
} from '../src/database/models/index.js';
import { addDays, localDate, zonedToUtc } from '../src/utils/workTime.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 14A — entity HRMS dashboard and employee / organisation report (rows 170, 172). */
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
  for (const p of [c.manager, c.report, c.indirect]) {
    await send(admin, 'put', `/api/v1/employees/${p.employee.id}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });
    await send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
  }
});

describe('entity dashboard (row 170)', () => {
  it('counts today for the people in scope; payroll only for payroll users', async () => {
    const day = (employee, statusCode, late = 0) =>
      AttendanceDay.create({
        employeeId: employee.id,
        entityId: oes.id,
        attendanceDate: today(),
        statusCode,
        lateMinutes: late,
        lateApplicableMinutes: late,
        ruleSnapshotJson: {},
        calculatedAt: new Date(),
      });
    await day(c.report.employee, 'PRESENT', 12);
    await day(c.indirect.employee, 'ABSENT');
    await EntityHoliday.create({
      entityId: oes.id,
      holidayDate: addDays(today(), 5),
      name: 'Founders day',
      holidayType: 'PUBLIC',
      isPaid: true,
      overridesWeekOff: false,
      status: 'ACTIVE',
    });

    const all = (await admin.agent.get(`/api/v1/hrms/dashboard?entityId=${oes.id}`)).body.data;
    expect(all.people.active).toBe(3);
    expect(all.today).toMatchObject({ present: 1, absent: 1, late: 1, recorded: 2 });
    // Stage 18E: 14 days for the sparklines, the last one is today with the same counts.
    expect(all.trend).toHaveLength(14);
    expect(all.trend.at(-1)).toMatchObject({ date: all.date, present: 1, absent: 1, late: 1 });
    expect(all.holidays.map((h) => h.name)).toEqual(['Founders day']);
    expect(all.payroll).toBeNull(); // no payroll month yet

    const manager = await signIn(app, { user: c.manager.user });
    const mine = (await manager.agent.get(`/api/v1/hrms/dashboard?entityId=${oes.id}`)).body.data;
    expect(mine.today.recorded).toBe(2); // report and indirect are both in the manager's team
    expect(mine).not.toHaveProperty('payroll.runId');
  });
});

describe('dashboard check-in flow, late average and live feed (Stage 21A)', () => {
  it('buckets first check-ins per 15 minutes, finds the grace cutoff, and lists today’s punches newest first', async () => {
    const at = (hhmm) => zonedToUtc(today(), hhmm, 'Asia/Kolkata');
    const day = (employee, inAt, late) =>
      AttendanceDay.create({
        employeeId: employee.id,
        entityId: oes.id,
        attendanceDate: today(),
        statusCode: 'PRESENT',
        scheduledStartAt: at('09:00'),
        effectiveInAt: at(inAt),
        lateMinutes: late,
        lateApplicableMinutes: late,
        ruleSnapshotJson: { policy: { graceInMinutes: 15 } },
        calculatedAt: new Date(),
      });
    await day(c.manager.employee, '08:52', 0);
    await day(c.report.employee, '09:05', 0);
    await day(c.indirect.employee, '09:40', 40);
    const punch = (employee, hhmm, punchType) =>
      AttendancePunch.create({
        employeeId: employee.id,
        entityId: oes.id,
        attendanceDate: today(),
        punchAt: at(hhmm),
        punchType,
        source: 'BIOMETRIC',
      });
    await punch(c.manager.employee, '08:52', 'UNKNOWN');
    await punch(c.report.employee, '09:05', 'IN');
    await punch(c.manager.employee, '13:10', 'UNKNOWN');
    const voided = await punch(c.indirect.employee, '09:39', 'IN');
    await voided.update({ voidedAt: new Date(), voidReason: 'Duplicate' });

    const data = (await admin.agent.get(`/api/v1/hrms/dashboard?entityId=${oes.id}`)).body.data;
    expect(data.today.lateAvgMinutes).toBe(40);
    expect(data.today.graceCutoff).toBe('09:15');
    // 08:45 … 09:30 (the 09:40 arrival is in the 09:30 bucket): one on time, one on time, one late
    expect(data.today.arrivals).toEqual([
      { from: '08:45', onTime: 1, late: 0 },
      { from: '09:00', onTime: 1, late: 0 },
      { from: '09:15', onTime: 0, late: 0 },
      { from: '09:30', onTime: 0, late: 1 },
    ]);
    // Newest first; a device punch without direction is IN when first of the day, PUNCH later; voided left out
    expect(data.recentPunches.map((p) => [p.employee.displayName, p.time, p.kind])).toEqual([
      [c.manager.employee.displayName, '13:10', 'PUNCH'],
      [c.report.employee.displayName, '09:05', 'IN'],
      [c.manager.employee.displayName, '08:52', 'IN'],
    ]);
  });

  it('is empty and null when nothing is recorded today', async () => {
    const data = (await admin.agent.get(`/api/v1/hrms/dashboard?entityId=${oes.id}`)).body.data;
    expect(data.today).toMatchObject({ arrivals: [], lateAvgMinutes: null, graceCutoff: null });
    expect(data.recentPunches).toEqual([]);
  });
});

describe('month punctuality (Stage 21E)', () => {
  it('counts check-ins on time, up to 15 minutes late and more than 15 minutes late', async () => {
    const at = (hhmm) => zonedToUtc(today(), hhmm, 'Asia/Kolkata');
    const day = (employee, inAt, late) =>
      AttendanceDay.create({
        employeeId: employee.id,
        entityId: oes.id,
        attendanceDate: today(),
        statusCode: 'PRESENT',
        scheduledStartAt: at('09:00'),
        effectiveInAt: at(inAt),
        lateMinutes: late,
        lateApplicableMinutes: late,
        ruleSnapshotJson: {},
        calculatedAt: new Date(),
      });
    await day(c.manager.employee, '08:55', 0);
    await day(c.report.employee, '09:10', 10);
    await day(c.indirect.employee, '09:40', 40);
    const [y, m] = today().split('-').map(Number);
    const data = (await admin.agent.get(`/api/v1/hrms/dashboard/month?entityId=${oes.id}&year=${y}&month=${m}`)).body
      .data;
    expect(data.punctuality).toEqual({ onTime: 1, lateUnder15: 1, lateOver15: 1 });
  });
});

describe('employee and organisation report (row 172)', () => {
  it('lists people with their employment record; filters; Excel; no private fields', async () => {
    const create = async (kind, body) =>
      (await send(admin, 'post', `/api/v1/org/${kind}`).send({ entityId: Number(oes.id), ...body })).body.data;
    const teacher = await create('designations', { code: 'TCH', name: 'Teacher' });
    const science = await create('departments', { code: 'SCI', name: 'Science' });
    const active = await EmploymentStatus.findOne({ where: { code: 'ACTIVE' } });
    await send(admin, 'post', `/api/v1/employees/${c.report.employee.id}/employment-records`).send({
      entityId: Number(oes.id),
      effectiveFrom: '2026-02-01',
      changeType: 'JOINING',
      employmentStatusId: Number(active.id),
      designationId: teacher.id,
      departmentId: science.id,
      reason: 'Joined',
    });

    const report = (await admin.agent.get(`/api/v1/hrms/reports/people?entityId=${oes.id}`)).body.data;
    expect(report.rows).toHaveLength(3);
    const row = report.rows.find((r) => r.employeeId === Number(c.report.employee.id));
    expect(row).toMatchObject({ designation: 'Teacher', department: 'Science', joiningDate: '2026-02-01' });
    expect(Object.keys(row)).not.toEqual(expect.arrayContaining(['dateOfBirth', 'pan']));

    const filtered = (
      await admin.agent.get(`/api/v1/hrms/reports/people?entityId=${oes.id}&departmentId=${science.id}`)
    ).body.data;
    expect(filtered.rows.map((r) => r.employeeId)).toEqual([Number(c.report.employee.id)]);

    const file = await admin.agent
      .get(`/api/v1/hrms/reports/people?entityId=${oes.id}&format=xlsx`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (d) => chunks.push(d));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(file.body);
    expect(book.getWorksheet('People').rowCount).toBe(4);

    // Without employee_hr.view: refused.
    const manager = await signIn(app, { user: c.manager.user });
    expect((await manager.agent.get(`/api/v1/hrms/reports/people?entityId=${oes.id}`)).status).toBe(403);
  });
});
