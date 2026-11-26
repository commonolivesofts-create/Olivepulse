import { beforeEach, describe, expect, it } from 'vitest';
import {
  AuditLog,
  Employee,
  EmployeeEmploymentRecord,
  EmploymentStatus,
  Entity,
  User,
} from '../src/database/models/index.js';
import { localDate, addDays } from '../src/utils/workTime.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 11B — personal profile and dated employment record (rows 25–27, 29, 30; decisions 2, 3). */
const app = buildApp();
let c;
let admin;
let oes;
let ospl;
let m;
const today = () => localDate(new Date(), 'Asia/Kolkata');

const record = (person, body) =>
  send(admin, 'post', `/api/v1/employees/${person.employee.id}/employment-records`).send({
    entityId: Number(oes.id),
    reason: 'HR update',
    ...body,
  });
const status = async (code) => Number((await EmploymentStatus.findOne({ where: { code } })).id);

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
  ospl = await Entity.findOne({ where: { code: 'OSPL' } });
  for (const p of [c.report, c.indirect]) {
    await send(admin, 'post', `/api/v1/employees/${p.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
  }
  const create = async (kind, body) =>
    (await send(admin, 'post', `/api/v1/org/${kind}`).send({ entityId: Number(oes.id), ...body })).body.data;
  m = {
    location: await create('locations', { code: 'MAIN', name: 'Main campus' }),
    teacher: await create('designations', { code: 'TCH', name: 'Teacher' }),
    senior: await create('designations', { code: 'STCH', name: 'Senior teacher' }),
    grade: await create('grades', { code: 'G1', name: 'Grade 1' }),
    otherLocation: (
      await send(admin, 'post', '/api/v1/org/locations').send({ entityId: Number(ospl.id), code: 'HQ', name: 'HQ' })
    ).body.data,
  };
});

describe('personal profile (row 25)', () => {
  it('HR edits everything; the person edits only contact and emergency details; others see nothing', async () => {
    const hr = await send(admin, 'put', `/api/v1/employees/${c.report.employee.id}/personal-profile`).send({
      dateOfBirth: '1990-05-01',
      gender: 'Female',
      personalEmail: 'me@example.com',
      emergencyName: 'A. Person',
      emergencyPhone: '9999999999',
    });
    expect(hr.status).toBe(200);
    const audit = await AuditLog.findOne({ where: { action: 'PERSONAL_PROFILE_UPDATED' } });
    expect(JSON.stringify(audit.newValueJson)).not.toMatch(/1990|9999999999/);

    await send(admin, 'put', `/api/v1/employees/${c.report.employee.id}/module-access`).send({
      tasksEnabled: true,
      hrmsEnabled: true,
    });
    const me = await signIn(app, { user: c.report.user });
    expect(
      (
        await send(me, 'put', `/api/v1/employees/${c.report.employee.id}/personal-profile`).send({
          personalPhone: '8888',
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await send(me, 'put', `/api/v1/employees/${c.report.employee.id}/personal-profile`).send({
          dateOfBirth: '1991-01-01',
        })
      ).status,
    ).toBe(400);
    const mine = (await me.agent.get(`/api/v1/employees/${c.report.employee.id}/hr-profile`)).body.data;
    expect(mine).toMatchObject({ view: 'SELF', personal: { dateOfBirth: '1990-05-01', personalPhone: '8888' } });
    expect((await me.agent.get(`/api/v1/employees/${c.indirect.employee.id}/hr-profile`)).status).toBe(404);
  });
});

describe('employment record (rows 26, 27, 29, 30)', () => {
  it('starts with joining; a promotion carries the rest over, closes the previous record and fills the job title', async () => {
    expect(
      (
        await record(c.report, {
          effectiveFrom: '2026-01-01',
          changeType: 'PROMOTION',
          employmentStatusId: await status('ACTIVE'),
        })
      ).status,
    ).toBe(400);
    const wrongEntity = await record(c.report, {
      effectiveFrom: '2026-01-01',
      changeType: 'JOINING',
      employmentStatusId: await status('PROBATION'),
      locationId: m.otherLocation.id,
    });
    expect(wrongEntity.body.error.details[0].field).toBe('locationId');

    const joined = await record(c.report, {
      effectiveFrom: '2026-01-01',
      changeType: 'JOINING',
      employmentStatusId: await status('PROBATION'),
      locationId: m.location.id,
      designationId: m.teacher.id,
      gradeId: m.grade.id,
      probationEnd: '2026-06-30',
      noticeDays: 30,
    });
    expect(joined.status).toBe(201);
    expect((await Employee.findByPk(c.report.employee.id)).jobTitle).toBe('Teacher');

    expect((await record(c.report, { effectiveFrom: '2025-12-01', changeType: 'CHANGE' })).status).toBe(400); // never rewrites history
    const promoted = await record(c.report, {
      effectiveFrom: '2026-07-01',
      changeType: 'PROMOTION',
      designationId: m.senior.id,
      employmentStatusId: await status('ACTIVE'),
    });
    expect(promoted.body.data.record).toMatchObject({
      location: { code: 'MAIN' },
      grade: { code: 'G1' },
      designation: { code: 'STCH' },
      noticeDays: 30,
    });
    expect((await EmployeeEmploymentRecord.findByPk(joined.body.data.record.id)).effectiveTo).toBe('2026-06-30');
    expect((await Employee.findByPk(c.report.employee.id)).jobTitle).toBe('Senior teacher');

    const profile = (await admin.agent.get(`/api/v1/employees/${c.report.employee.id}/hr-profile`)).body.data;
    expect(profile.employment[0].current.changeType).toBe('PROMOTION');
    expect(profile.employment[0].history).toHaveLength(2);
  });

  it('a separation makes the person inactive from the relieving date, not before; reports must be moved first', async () => {
    await record(c.report, {
      effectiveFrom: '2026-01-01',
      changeType: 'JOINING',
      employmentStatusId: await status('ACTIVE'),
    });
    const later = addDays(today(), 10);
    const noDate = await record(c.report, {
      effectiveFrom: addDays(today(), -1),
      changeType: 'SEPARATION',
      employmentStatusId: await status('RESIGNED'),
    });
    expect(noDate.body.error.details[0].field).toBe('relievingDate');
    await record(c.report, {
      effectiveFrom: addDays(today(), -1),
      changeType: 'SEPARATION',
      employmentStatusId: await status('RESIGNED'),
      relievingDate: later,
    });
    expect((await Employee.findByPk(c.report.employee.id)).status).toBe('ACTIVE'); // relieving date in the future

    await record(c.indirect, {
      effectiveFrom: '2026-01-01',
      changeType: 'JOINING',
      employmentStatusId: await status('ACTIVE'),
    });
    const now = await record(c.indirect, {
      effectiveFrom: today(),
      changeType: 'SEPARATION',
      employmentStatusId: await status('RELIEVED'),
      relievingDate: today(),
    });
    expect(now.body.data.applied.deactivated).toBe(true);
    expect((await Employee.findByPk(c.indirect.employee.id)).status).toBe('INACTIVE');
    expect((await User.findOne({ where: { employeeId: c.indirect.employee.id } })).status).toBe('DISABLED');

    // Someone with direct reports is not deactivated automatically: the problem is reported instead.
    await send(admin, 'post', `/api/v1/employees/${c.manager.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
    await record(c.manager, {
      effectiveFrom: '2026-01-01',
      changeType: 'JOINING',
      employmentStatusId: await status('ACTIVE'),
    });
    const boss = await record(c.manager, {
      effectiveFrom: today(),
      changeType: 'SEPARATION',
      employmentStatusId: await status('RELIEVED'),
      relievingDate: today(),
    });
    expect(boss.body.data.applied).toMatchObject({ deactivated: false });
    expect(boss.body.data.applied.problem).toBeTruthy();
    expect((await Employee.findByPk(c.manager.employee.id)).status).toBe('ACTIVE');
  });
});
