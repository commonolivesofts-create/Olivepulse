import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { env } from '../src/config/env.js';
import {
  DailyReportAttachment,
  DailyReportRevision,
  Employee,
  Permission,
  Resource,
  Role,
  RolePermission,
  TaskAttachment,
} from '../src/database/models/index.js';
import { housekeeping } from '../src/jobs/scheduler.js';
import { checkFile, cleanFileName } from '../src/services/attachments/fileTypes.js';
import { filePath } from '../src/services/attachments/storage.js';
import { addDays, localDate } from '../src/utils/workTime.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/** Attachments on tasks and daily reports (D-103 … D-111). Files go to UPLOAD_DIR = server/.uploads-test. */
const app = buildApp();
let c;
let admin;
const eid = (person) => Number(person.employee.id);
const api = (path) => `/api/v1${path}`;
const DAY = 86400000;

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');
const EXE = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200, 1)]);
const text = (value) => Buffer.from(value, 'utf8');

const attach = (session, url, buffer, name) => send(session, 'post', api(url)).attach('file', buffer, name);
const binary = (res, callback) => {
  const chunks = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
};
const download = (session, url) => session.agent.get(api(url)).buffer(true).parse(binary);
const createTask = (session, body) => send(session, 'post', api('/tasks')).send({ title: 'A task', ...body });

beforeAll(async () => {
  await rm(env.uploadDir, { recursive: true, force: true });
});

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
});

describe('file checks (D-104)', () => {
  it('accepts real files of the allowed types and refuses renamed, dangerous, empty and too large ones', async () => {
    await expect(checkFile(PNG, 'screen.PNG')).resolves.toEqual({ mimeType: 'image/png', name: 'screen.PNG' });
    await expect(checkFile(PDF, 'brief.pdf')).resolves.toMatchObject({ mimeType: 'application/pdf' });
    await expect(checkFile(text('a,b\n1,2\n'), 'data.csv')).resolves.toMatchObject({ mimeType: 'text/csv' });
    await expect(checkFile(text('Notes – ünïcode'), 'notes.txt')).resolves.toMatchObject({ mimeType: 'text/plain' });

    await expect(checkFile(EXE, 'invoice.pdf')).rejects.toMatchObject({ code: 'FILE_NOT_ALLOWED' });
    await expect(checkFile(PNG, 'picture.pdf')).rejects.toMatchObject({ code: 'FILE_NOT_ALLOWED' });
    await expect(checkFile(text('<svg onload="alert(1)"/>'), 'logo.svg')).rejects.toMatchObject({
      code: 'FILE_NOT_ALLOWED',
    });
    await expect(checkFile(text('<script>x</script>'), 'page.html')).rejects.toMatchObject({
      code: 'FILE_NOT_ALLOWED',
    });
    await expect(checkFile(EXE, 'tool.exe')).rejects.toMatchObject({ code: 'FILE_NOT_ALLOWED' });
    await expect(checkFile(Buffer.from([0x50, 0x4b, 3, 4, 0, 0]), 'all.zip')).rejects.toMatchObject({
      code: 'FILE_NOT_ALLOWED',
    });
    await expect(checkFile(Buffer.from([65, 0, 66]), 'notes.txt')).rejects.toMatchObject({ code: 'FILE_NOT_ALLOWED' });
    await expect(checkFile(Buffer.alloc(0), 'empty.txt')).rejects.toMatchObject({ code: 'FILE_NOT_ALLOWED' });
    await expect(checkFile(Buffer.alloc(10 * 1024 * 1024 + 1, 65), 'big.txt')).rejects.toMatchObject({
      code: 'FILE_TOO_LARGE',
    });
  });

  it('cleans file names: no folders, no reserved characters, at most 200 characters', () => {
    expect(cleanFileName('..\\..\\windows\\evil<1>.pdf', 'pdf')).toBe('evil1.pdf');
    expect(cleanFileName('../etc/passwd.txt', 'txt')).toBe('passwd.txt');
    expect(cleanFileName('   ', 'png')).toBe('file.png');
    expect(cleanFileName(`${'a'.repeat(300)}.pdf`, 'pdf')).toHaveLength(200);
    expect(cleanFileName(`${'a'.repeat(300)}.pdf`, 'pdf').endsWith('.pdf')).toBe(true);
  });
});

describe('task files (D-107 … D-110)', () => {
  it('the creator attaches a file; everyone who sees the task can open it, nobody else', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    const task = (await createTask(manager, { assigneeEmployeeId: eid(c.report) })).body.data;

    const res = await attach(manager, `/tasks/${task.id}/attachments`, PNG, 'screen.png');
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ name: 'screen.png', mimeType: 'image/png', byteSize: PNG.length });
    const row = await TaskAttachment.findByPk(res.body.data.id);
    expect(row.storageKey).toMatch(/^[0-9a-f]{32}$/);
    // Stored under the random key, outside the web root, with the exact bytes.
    expect(await readFile(filePath(row.storageKey))).toEqual(PNG);

    const report = await signIn(app, { user: c.report.user });
    const list = (await report.agent.get(api(`/tasks/${task.id}/attachments`))).body;
    expect(list.data.map((f) => f.name)).toEqual(['screen.png']);
    expect(list.data[0]).toMatchObject({ uploadedBy: expect.any(String), canRemove: false });

    const file = await download(report, `/tasks/${task.id}/attachments/${row.id}/download`);
    expect(file.status).toBe(200);
    expect(file.body).toEqual(PNG);
    expect(file.headers).toMatchObject({
      'content-type': 'image/png',
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
    });
    expect(file.headers['content-disposition']).toMatch(/^inline; filename="screen.png"/);
    expect(file.headers['content-security-policy']).toMatch(/sandbox/);

    const outsider = await signIn(app, { user: c.peerReport.user });
    expect((await download(outsider, `/tasks/${task.id}/attachments/${row.id}/download`)).status).toBe(404);
    expect((await outsider.agent.get(api(`/tasks/${task.id}/attachments`))).status).toBe(404);
    // Another task's id with this file id is not found either.
    const other = (await createTask(manager, { assigneeEmployeeId: eid(c.report) })).body.data;
    expect((await download(report, `/tasks/${other.id}/attachments/${row.id}/download`)).status).toBe(404);
  });

  it('downloads PDFs and Office files instead of showing them, with a safe UTF-8 name', async () => {
    const task = (await createTask(admin, { assigneeEmployeeId: eid(c.report) })).body.data;
    const res = await attach(admin, `/tasks/${task.id}/attachments`, PDF, 'Angebot – März.pdf');
    expect(res.body.data.name).toBe('Angebot – März.pdf');
    const file = await download(admin, `/tasks/${task.id}/attachments/${res.body.data.id}/download`);
    expect(file.headers['content-disposition']).toBe(
      `attachment; filename="Angebot _ M_rz.pdf"; filename*=UTF-8''${encodeURIComponent('Angebot – März.pdf')}`,
    );
  });

  it('refuses wrong files, an 11th file, closed tasks and people who may not edit the task', async () => {
    const task = (await createTask(admin, { assigneeEmployeeId: eid(c.report) })).body.data;
    const url = `/tasks/${task.id}/attachments`;
    expect((await attach(admin, url, EXE, 'invoice.pdf')).body.error.code).toBe('FILE_NOT_ALLOWED');
    expect((await send(admin, 'post', api(url))).body.error.code).toBe('NO_FILE');
    const big = await attach(admin, url, Buffer.alloc(10 * 1024 * 1024 + 10, 65), 'big.txt');
    expect(big.status).toBe(413);

    for (let i = 1; i <= 10; i += 1) {
      expect((await attach(admin, url, text(`file ${i}`), `n${i}.txt`)).status).toBe(201);
    }
    expect((await attach(admin, url, text('one more'), 'n11.txt')).body.error.code).toBe('TOO_MANY_FILES');

    // The assignee may add files (they may edit the task); a project member who only reads it may not.
    const project = (await send(admin, 'post', api('/projects')).send({ name: 'P', ownerEmployeeId: eid(c.manager) }))
      .body.data;
    await send(admin, 'post', api(`/projects/${project.id}/members`)).send({ employeeId: eid(c.report) });
    await send(admin, 'post', api(`/projects/${project.id}/members`)).send({ employeeId: eid(c.peerReport) });
    const projectTask = (await createTask(admin, { projectId: project.id, assigneeEmployeeId: eid(c.report) })).body
      .data;
    const reader = await signIn(app, { user: c.peerReport.user });
    expect((await reader.agent.get(api(`/tasks/${projectTask.id}/attachments`))).body.meta.can.attach).toBe(false);
    expect((await attach(reader, `/tasks/${projectTask.id}/attachments`, PNG, 'x.png')).status).toBe(403);
    const assignee = await signIn(app, { user: c.report.user });
    expect((await attach(assignee, `/tasks/${projectTask.id}/attachments`, PNG, 'x.png')).status).toBe(201);

    // Closed tasks are read-only (D-32).
    await send(admin, 'post', api(`/tasks/${projectTask.id}/transition`)).send({
      toStatus: 'CANCELLED',
      reason: 'Not needed',
      rowVersion: projectTask.rowVersion,
    });
    expect((await attach(assignee, `/tasks/${projectTask.id}/attachments`, PNG, 'y.png')).body.error.code).toBe(
      'TASK_CLOSED',
    );
  });

  it('removing hides the file at once, is in the activity, and an Admin needs a reason for others’ files', async () => {
    const report = await signIn(app, { user: c.report.user });
    // Their own task waits for their manager (D-119); files can be added meanwhile.
    const task = (await createTask(report, { approverEmployeeId: eid(c.manager) })).body.data;
    const url = `/tasks/${task.id}/attachments`;
    const mine = (await attach(report, url, PNG, 'mine.png')).body.data;
    const theirs = (await attach(admin, url, PDF, 'admin.pdf')).body.data;

    expect((await send(report, 'delete', api(`${url}/${theirs.id}`))).status).toBe(403);
    expect((await send(report, 'delete', api(`${url}/${mine.id}`))).status).toBe(200);
    expect((await download(report, `${url}/${mine.id}/download`)).status).toBe(404);
    expect((await TaskAttachment.findByPk(mine.id)).deletedAt).not.toBeNull(); // the row stays (history)

    const own = (await attach(report, url, PNG, 'again.png')).body.data;
    expect((await send(admin, 'delete', api(`${url}/${own.id}`))).body.error.details[0].field).toBe('reason');
    expect((await send(admin, 'delete', api(`${url}/${own.id}`)).send({ reason: 'Private data' })).status).toBe(200);

    const activity = (await report.agent.get(api(`/tasks/${task.id}/activity`))).body.data;
    const types = activity.map((a) => a.type);
    expect(types.filter((t) => t === 'file_added')).toHaveLength(3);
    expect(types.filter((t) => t === 'file_removed')).toHaveLength(2);
    expect(activity.find((a) => a.type === 'file_removed' && a.reason)).toMatchObject({
      reason: 'Private data',
      oldValue: { file: 'again.png' },
    });
  });

  it('without the tasks.attach permission nobody but Admins can add files', async () => {
    const permission = await Permission.findOne({
      where: { actionCode: 'attach' },
      include: [{ model: Resource, as: 'resource', where: { code: 'tasks' } }],
    });
    const employee = await Role.findOne({ where: { code: 'EMPLOYEE' } });
    await RolePermission.destroy({ where: { roleId: employee.id, permissionId: permission.id } });
    const report = await signIn(app, { user: c.report.user });
    // Their own task waits for their manager (D-119); files can be added meanwhile.
    const task = (await createTask(report, { approverEmployeeId: eid(c.manager) })).body.data;
    expect(task.can.attach).toBe(false);
    expect((await attach(report, `/tasks/${task.id}/attachments`, PNG, 'x.png')).status).toBe(403);
  });
});

describe('daily report files (D-107, D-109, D-110)', () => {
  const today = () => localDate(new Date(), 'UTC');
  const entry = { workType: 'MEETING', description: 'Planning', minutesSpent: 30 };
  let report;
  let manager;

  beforeEach(async () => {
    await Employee.update({ hiredOn: '2026-01-01' }, { where: {} });
    await send(admin, 'put', api('/admin/work-calendar')).send({
      timezone: 'UTC',
      workingWeekdays: [1, 2, 3, 4, 5, 6, 7],
      activeFrom: '2026-01-01',
    });
    report = await signIn(app, { user: c.report.user });
    manager = await signIn(app, { user: c.manager.user });
  });

  const day = (session, date) => session.agent.get(api(`/daily-reports/days/${date}`));
  const saveDraft = async (date) => {
    const current = (await day(report, date)).body.data.report;
    return send(report, 'put', api(`/daily-reports/days/${date}`)).send({
      entries: [entry],
      ...(current ? { updatedAt: current.updatedAt } : {}),
    });
  };
  const submit = async (date) => {
    const current = (await day(report, date)).body.data.report;
    return send(report, 'post', api(`/daily-reports/days/${date}/submit`)).send({
      entries: [entry],
      updatedAt: current?.updatedAt,
    });
  };

  it('the author attaches files to their draft; managers see them only once it is submitted', async () => {
    const date = today();
    expect((await attach(report, `/daily-reports/days/${date}/attachments`, PNG, 'x.png')).body.error.code).toBe(
      'REPORT_NOT_SAVED',
    );
    await saveDraft(date);
    const res = await attach(report, `/daily-reports/days/${date}/attachments`, PDF, 'notes.pdf');
    expect(res.status).toBe(201);
    expect(res.body.data.map((f) => f.name)).toEqual(['notes.pdf']);

    const mine = (await day(report, date)).body.data;
    expect(mine.can.attach).toBe(true);
    const [file] = mine.report.attachments;
    const url = `/daily-reports/${mine.report.id}/attachments/${file.id}/download`;
    expect((await download(report, url)).body).toEqual(PDF);
    expect((await download(manager, url)).status).toBe(404); // drafts stay private (D-54)
    expect(await DailyReportRevision.count()).toBe(0); // no revisions for drafts

    await submit(date);
    expect((await download(manager, url)).status).toBe(200);
    const peer = await signIn(app, { user: c.peerManager.user });
    expect((await download(peer, url)).status).toBe(404);
  });

  it('a project Lead does not get the files of a report (D-107: membership never opens daily reports)', async () => {
    const project = (
      await send(admin, 'post', api('/projects')).send({ name: 'P', ownerEmployeeId: eid(c.peerManager) })
    ).body.data;
    await send(admin, 'post', api(`/projects/${project.id}/members`)).send({ employeeId: eid(c.report) });
    const date = today();
    await saveDraft(date);
    await attach(report, `/daily-reports/days/${date}/attachments`, PNG, 'x.png');
    await submit(date);
    const { report: saved } = (await day(report, date)).body.data;
    const lead = await signIn(app, { user: c.peerManager.user });
    expect(
      (await download(lead, `/daily-reports/${saved.id}/attachments/${saved.attachments[0].id}/download`)).status,
    ).toBe(404);
  });

  it('after submitting, adding and removing files are revisions; a locked report keeps its files', async () => {
    const date = today();
    await submit(date);
    await attach(report, `/daily-reports/days/${date}/attachments`, PNG, 'screen.png');
    const { report: saved } = (await day(report, date)).body.data;
    await send(report, 'delete', api(`/daily-reports/${saved.id}/attachments/${saved.attachments[0].id}`));
    const revisions = await DailyReportRevision.findAll({ order: [['revisionNo', 'ASC']] });
    expect(revisions.map((r) => r.changeReason)).toEqual(['File added: screen.png', 'File removed: screen.png']);
    expect(revisions[0].afterJson.attachments).toEqual([expect.objectContaining({ name: 'screen.png' })]);

    // A report of 10 days ago, submitted late: past its edit window, so its files can no longer change.
    const old = addDays(date, -10);
    await submit(old);
    expect((await attach(report, `/daily-reports/days/${old}/attachments`, PNG, 'late.png')).body.error.code).toBe(
      'REPORT_LOCKED',
    );
  });

  it("an Admin removes a file from someone's submitted report only with a reason, as a correction", async () => {
    const date = today();
    await saveDraft(date);
    await attach(report, `/daily-reports/days/${date}/attachments`, PNG, 'private.png');
    await submit(date);
    const { report: saved } = (await day(report, date)).body.data;
    const url = api(`/daily-reports/${saved.id}/attachments/${saved.attachments[0].id}`);
    expect((await admin.agent.get(api(`/daily-reports/${saved.id}`))).body.data.can.removeAttachments).toBe(true);
    expect((await send(manager, 'delete', url).send({ reason: 'x' })).status).toBe(403);
    expect((await send(admin, 'delete', url)).body.error.details[0].field).toBe('reason');
    expect((await send(admin, 'delete', url).send({ reason: 'Contains a password' })).status).toBe(200);
    const detail = (await admin.agent.get(api(`/daily-reports/${saved.id}`))).body.data;
    expect(detail.attachments).toEqual([]);
    expect(detail.revisions[0]).toMatchObject({
      correction: true,
      changeReason: 'File removed: private.png — Contains a password',
    });
  });

  it('at most 5 files per report', async () => {
    const date = today();
    await saveDraft(date);
    for (let i = 1; i <= 5; i += 1) {
      expect((await attach(report, `/daily-reports/days/${date}/attachments`, text(`${i}`), `${i}.txt`)).status).toBe(
        201,
      );
    }
    expect((await attach(report, `/daily-reports/days/${date}/attachments`, text('6'), '6.txt')).body.error.code).toBe(
      'TOO_MANY_FILES',
    );
  });
});

describe('cleaning up (D-110)', () => {
  it('deletes a removed file from disk 30 days later; the row stays for the history', async () => {
    const task = (await createTask(admin, { assigneeEmployeeId: eid(c.report) })).body.data;
    const file = (await attach(admin, `/tasks/${task.id}/attachments`, PNG, 'old.png')).body.data;
    const recent = (await attach(admin, `/tasks/${task.id}/attachments`, PNG, 'recent.png')).body.data;
    await send(admin, 'delete', api(`/tasks/${task.id}/attachments/${file.id}`));
    await send(admin, 'delete', api(`/tasks/${task.id}/attachments/${recent.id}`));
    await TaskAttachment.update({ deletedAt: new Date(Date.now() - 31 * DAY) }, { where: { id: file.id } });

    const result = await housekeeping();
    expect(result.files).toBe(1);
    const [oldRow, recentRow] = await Promise.all([
      TaskAttachment.findByPk(file.id),
      TaskAttachment.findByPk(recent.id),
    ]);
    expect(existsSync(filePath(oldRow.storageKey))).toBe(false);
    expect(existsSync(filePath(recentRow.storageKey))).toBe(true);
    expect(await DailyReportAttachment.count()).toBe(0);
  });
});
