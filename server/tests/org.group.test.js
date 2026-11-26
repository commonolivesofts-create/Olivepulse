import { beforeEach, describe, expect, it } from 'vitest';
import {
  AuditLog,
  Department,
  Employee,
  EmployeeEntityAssignment,
  Entity,
  OrgLocation,
  User,
} from '../src/database/models/index.js';
import { financialYearOf } from '../src/modules/org/group.service.js';
import { parseCsv } from '../src/modules/org/orgImport.service.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Stage 11D — group profile, entity statutory profile and financial year, overview, import (rows 7, 9, 10, 12, 23). */
const app = buildApp();
let c;
let admin;
let oes;

const csv = (lines) => Buffer.from(lines.join('\r\n'), 'utf8');
const importFile = (type, mode, lines) =>
  send(admin, 'post', '/api/v1/org-imports')
    .field('type', type)
    .field('entityId', String(oes.id))
    .field('mode', mode)
    .attach('file', csv(lines), `${type}.csv`);

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
  oes = await Entity.findOne({ where: { code: 'OES' } });
});

describe('group and entity profile (rows 7, 9, 10)', () => {
  it('saves the group profile and private statutory details; the financial year is dated', async () => {
    const saved = await send(admin, 'put', '/api/v1/group/profile').send({ code: 'olive', name: 'Olive Group' });
    expect(saved.body.data).toMatchObject({ code: 'OLIVE', name: 'Olive Group', status: 'ACTIVE' });

    const bad = await send(admin, 'put', `/api/v1/entities/${oes.id}/statutory`).send({ pan: 'NOTAPAN' });
    expect(bad.body.error.details[0].field).toBe('pan');
    const statutory = await send(admin, 'put', `/api/v1/entities/${oes.id}/statutory`).send({
      legalName: 'Olive English School',
      pan: 'abcde1234f',
    });
    expect(statutory.body.data).toMatchObject({ pan: 'ABCDE1234F', legalName: 'Olive English School' });
    const audit = await AuditLog.findOne({ where: { action: 'ENTITY_STATUTORY_UPDATED' } });
    expect(JSON.stringify(audit.newValueJson)).not.toContain('ABCDE1234F');

    const manager = await signIn(app, { user: c.manager.user });
    expect((await manager.agent.get(`/api/v1/entities/${oes.id}/statutory`)).status).toBe(403);

    const fy = await send(admin, 'post', `/api/v1/entities/${oes.id}/financial-years`).send({
      startMonth: 4,
      effectiveFrom: '2026-04-01',
    });
    expect(fy.status).toBe(201);
    expect(fy.body.data.current).toMatchObject({ startMonth: 4, from: '2026-04-01', to: '2027-03-31' });
    const back = await send(admin, 'post', `/api/v1/entities/${oes.id}/financial-years`).send({
      startMonth: 1,
      effectiveFrom: '2026-01-01',
    });
    expect(back.body.error.details[0].field).toBe('effectiveFrom'); // history is never rewritten
    expect(financialYearOf(1, '2026-11-26')).toEqual({ label: '2026', from: '2026-01-01', to: '2026-12-31' });
    expect(financialYearOf(4, '2027-02-10').label).toBe('2026–27');
  });

  it('the overview counts people per entity; payroll totals only with payroll access', async () => {
    await send(admin, 'post', `/api/v1/employees/${c.report.employee.id}/entity-assignments`).send({
      entityId: Number(oes.id),
      isPrimary: true,
      effectiveFrom: '2026-01-01',
    });
    const overview = (await admin.agent.get('/api/v1/group/overview')).body.data;
    expect(overview.entities.find((e) => e.entity.code === 'OES')).toMatchObject({
      headcount: 1,
      present: 0,
      onLeave: 0,
    });
    expect(overview.showsPayroll).toBe(true);
    const manager = await signIn(app, { user: c.manager.user });
    expect((await manager.agent.get('/api/v1/group/overview')).status).toBe(403);
  });
});

describe('import (row 23)', () => {
  it('reads CSV with quotes', () => {
    expect(parseCsv('a,"b, c","say ""hi"""\r\n1,2,3')).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['1', '2', '3'],
    ]);
  });

  it('previews without saving, refuses a file with errors, imports all rows at once', async () => {
    const lines = [
      'Department code *,Name *,Parent department code,Manager employee code',
      'ACAD,Academics,,',
      'SCI,Science,ACAD,', // parent from an earlier row of the same file
      'ACAD,Duplicate,,', // duplicate inside the file
    ];
    const preview = await importFile('departments', 'PREVIEW', lines);
    expect(preview.body.data).toMatchObject({ total: 3, valid: 2, errors: 1, imported: false });
    expect(preview.body.data.rows[2]).toMatchObject({ rowNo: 4, result: 'ERROR' });
    expect(await Department.count()).toBe(0);

    const refused = await importFile('departments', 'IMPORT', lines);
    expect(refused.body.data.imported).toBe(false);
    expect(await Department.count()).toBe(0);

    const ok = await importFile('departments', 'IMPORT', lines.slice(0, 3));
    expect(ok.status).toBe(201);
    expect(await Department.count()).toBe(2);
    const sci = await Department.findOne({ where: { code: 'SCI' } });
    expect(Number(sci.parentDepartmentId)).toBe(Number((await Department.findOne({ where: { code: 'ACAD' } })).id));
    expect(await AuditLog.count({ where: { action: 'ORG_IMPORT_APPLIED' } })).toBe(1);

    const loc = await importFile('locations', 'IMPORT', [
      'Location code *,Name *,Address',
      'main,Main campus,"Road 1, City"',
    ]);
    expect(loc.status).toBe(201);
    expect((await OrgLocation.findOne({ where: { code: 'MAIN' } })).address).toBe('Road 1, City');
  });

  it('imports employees with their entity, without sending invitations', async () => {
    const managerCode = c.manager.employee.employeeCode;
    const lines = [
      'Employee code,First name *,Last name *,Work email *,Phone,Job title,Role,Manager employee code,Joining date *',
      `T-100,Asha,Rao,asha@example.com,,Teacher,MANAGER,${managerCode},2026-06-01`,
      'T-101,Ravi,Kumar,ravi@example.com,,Teacher,,T-100,2026-06-01', // manager from the row above
      'T-102,Bad,Date,bad@example.com,,,,,2026-13-01',
      `T-103,Dup,Email,${c.report.user.email},,,,,2026-06-01`,
    ];
    const preview = await importFile('employees', 'PREVIEW', lines);
    expect(preview.body.data.rows.map((r) => r.result)).toEqual(['OK', 'OK', 'ERROR', 'ERROR']);
    expect(await Employee.count({ where: { employeeCode: ['T-100', 'T-101'] } })).toBe(0);

    const done = await importFile('employees', 'IMPORT', lines.slice(0, 3));
    expect(done.status).toBe(201);
    const ravi = await Employee.findOne({ where: { employeeCode: 'T-101' } });
    const asha = await Employee.findOne({ where: { employeeCode: 'T-100' } });
    expect(Number(ravi.managerEmployeeId)).toBe(Number(asha.id));
    expect(ravi.hiredOn).toBe('2026-06-01');
    expect((await User.findOne({ where: { employeeId: ravi.id } })).status).toBe('INVITED');
    expect(
      await EmployeeEntityAssignment.count({ where: { employeeId: ravi.id, entityId: oes.id, isPrimary: true } }),
    ).toBe(1);

    const manager = await signIn(app, { user: c.manager.user });
    const forbidden = send(manager, 'post', '/api/v1/org-imports')
      .field('type', 'locations')
      .field('entityId', String(oes.id))
      .field('mode', 'PREVIEW')
      .attach('file', csv(['a', 'b']), 'x.csv');
    expect((await forbidden).status).toBe(403);
  });
});
