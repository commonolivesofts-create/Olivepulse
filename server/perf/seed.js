/**
 * Speed test data (5D-3, D-92, spec 10.2): fills the TEST database with a company of the target size —
 * 500 employees (10 teams), about 20,000 tasks with their history, a year of daily updates and saved days,
 * 40 projects and 50,000 audit rows. Made-up data for measuring only: it refuses any database whose name
 * does not end in "_test", so it can never touch olivepulse_dev or production. Run inside server/:
 *   npm run perf:seed
 */
import { env } from '../src/config/env.js';
import {
  sequelize,
  AuditLog,
  DailyReport,
  DailyReportEntry,
  Employee,
  Project,
  ProjectMember,
  Role,
  Task,
  TaskAssignmentHistory,
  TaskStatusHistory,
  User,
  UserRole,
} from '../src/database/models/index.js';
import { freezeFinishedDays } from '../src/modules/dailyReports/freeze.service.js';
import { hashPassword } from '../src/services/password.service.js';
import { addDays, datesBetween, localDate, weekdayIso } from '../src/utils/workTime.js';

if (!/_test$/.test(env.db.name)) {
  console.error(`Refusing: DB_NAME "${env.db.name}" must end in "_test". Use DB_NAME=olivepulse_test.`);
  process.exit(1);
}

export const PERF_PASSWORD = 'Perf-Test-Only-Passphrase-1';
const TEAMS = 10;
const PER_TEAM = 49; // + 10 managers + 1 Admin = 501 people
const TASKS = 20000;
const PROJECTS = 40;
const AUDIT_ROWS = 50000;
const DAY = 86400000;
let seed = 42;
// A fixed pseudo-random sequence, so every run builds the same company.
const random = () => {
  seed = (seed * 1103515245 + 12345) % 2 ** 31;
  return seed / 2 ** 31;
};
const pick = (list) => list[Math.floor(random() * list.length)];
const chunks = async (rows, size, insert) => {
  for (let i = 0; i < rows.length; i += size) await insert(rows.slice(i, i + size));
};

async function main() {
  const started = Date.now();
  const { resetData } = await import('../tests/helpers.js');
  await resetData();
  const today = localDate(new Date(), 'UTC');
  const yearAgo = addDays(today, -365);
  const passwordHash = await hashPassword(PERF_PASSWORD);
  const roles = Object.fromEntries((await Role.findAll()).map((r) => [r.code, r.id]));

  // ---------- People: Admin → 10 managers → 49 employees each ----------
  let counter = 0;
  const person = async (role, managerId) => {
    counter += 1;
    const code = `PERF-${String(counter).padStart(4, '0')}`;
    const employee = await Employee.create({
      employeeCode: code,
      firstName: role === 'ADMIN' ? 'Perf' : `Person`,
      lastName: role === 'ADMIN' ? 'Admin' : String(counter),
      displayName: role === 'ADMIN' ? 'Perf Admin' : `Person ${counter}`,
      status: 'ACTIVE',
      managerEmployeeId: managerId,
      hiredOn: yearAgo,
    });
    const user = await User.create({
      employeeId: employee.id,
      email: role === 'ADMIN' ? 'perf.admin@example.com' : `perf${counter}@example.com`,
      passwordHash,
      status: 'ACTIVE',
      emailVerifiedAt: new Date(),
    });
    await UserRole.create({ userId: user.id, roleId: roles[role] });
    return { employee, user };
  };
  const admin = await person('ADMIN', null);
  const everyone = [admin];
  for (let t = 0; t < TEAMS; t += 1) {
    const manager = await person('MANAGER', admin.employee.id);
    if (t === 0) await manager.user.update({ email: 'perf.manager@example.com' });
    everyone.push(manager);
    for (let e = 0; e < PER_TEAM; e += 1) everyone.push(await person('EMPLOYEE', manager.employee.id));
  }
  console.log(`${everyone.length} people`);

  // ---------- Work calendar, a year back ----------
  await sequelize.query(
    "INSERT INTO work_calendars (name, timezone, active_from, is_default) VALUES ('Company', 'UTC', ?, 1)",
    {
      replacements: [yearAgo],
    },
  );
  const [[calendar]] = await sequelize.query('SELECT id FROM work_calendars LIMIT 1');
  for (let w = 1; w <= 7; w += 1) {
    await sequelize.query('INSERT INTO work_calendar_days (calendar_id, weekday_iso, is_working) VALUES (?, ?, ?)', {
      replacements: [calendar.id, w, w <= 5],
    });
  }

  // ---------- Projects ----------
  const projects = [];
  for (let p = 0; p < PROJECTS; p += 1) {
    const project = await Project.create({
      projectCode: `PRF-${String(p + 1).padStart(3, '0')}`,
      name: `Project ${p + 1}`,
      ownerEmployeeId: pick(everyone).employee.id,
      status: 'ACTIVE',
    });
    projects.push(project);
    const members = new Set(Array.from({ length: 15 }, () => Number(pick(everyone).employee.id)));
    await ProjectMember.bulkCreate(
      [...members].map((employeeId) => ({ projectId: project.id, employeeId, memberRole: 'MEMBER' })),
    );
  }

  // ---------- Tasks with their history ----------
  const STATUSES = ['TODO', 'IN_PROGRESS', 'BLOCKED', 'IN_REVIEW', 'COMPLETED', 'COMPLETED', 'COMPLETED', 'CANCELLED'];
  const taskRows = [];
  for (let i = 0; i < TASKS; i += 1) {
    const createdAt = new Date(Date.now() - Math.floor(random() * 360) * DAY);
    const status = pick(STATUSES);
    const dueAt = random() < 0.8 ? new Date(createdAt.getTime() + Math.floor(random() * 30) * DAY) : null;
    taskRows.push({
      taskNo: `PRF-T${i + 1}`,
      title: `Task ${i + 1}`,
      creatorUserId: admin.user.id,
      assigneeEmployeeId: pick(everyone).employee.id,
      projectId: random() < 0.6 ? pick(projects).id : null,
      status,
      priority: pick(['LOW', 'MEDIUM', 'MEDIUM', 'HIGH', 'CRITICAL']),
      dueAt,
      estimatedMinutes: random() < 0.5 ? 60 * (1 + Math.floor(random() * 8)) : null,
      completedAt: status === 'COMPLETED' ? new Date(createdAt.getTime() + Math.floor(random() * 20 + 1) * DAY) : null,
      createdAt,
      updatedAt: createdAt,
    });
  }
  await chunks(taskRows, 2000, (rows) => Task.bulkCreate(rows, { silent: true }));
  const tasks = await Task.findAll({ attributes: ['id', 'assigneeEmployeeId', 'status', 'createdAt', 'completedAt'] });
  const assignments = tasks.map((t) => ({
    taskId: t.id,
    fromEmployeeId: null,
    toEmployeeId: t.assigneeEmployeeId,
    actorUserId: admin.user.id,
    changedAt: t.createdAt,
  }));
  await chunks(assignments, 2000, (rows) => TaskAssignmentHistory.bulkCreate(rows));
  const moves = [];
  for (const t of tasks) {
    if (t.status === 'TODO') continue;
    const started = new Date(t.createdAt.getTime() + DAY);
    moves.push({
      taskId: t.id,
      fromStatus: 'TODO',
      toStatus: 'IN_PROGRESS',
      changedByUserId: admin.user.id,
      changedAt: started,
    });
    if (t.status !== 'IN_PROGRESS') {
      moves.push({
        taskId: t.id,
        fromStatus: 'IN_PROGRESS',
        toStatus: t.status,
        changedByUserId: admin.user.id,
        changedAt: t.completedAt ?? new Date(started.getTime() + DAY),
        reason: ['BLOCKED', 'CANCELLED'].includes(t.status) ? 'Perf test' : null,
      });
    }
  }
  await chunks(moves, 2000, (rows) => TaskStatusHistory.bulkCreate(rows));
  console.log(`${tasks.length} tasks, ${moves.length} status changes`);

  // ---------- A year of daily updates (85% of working days) ----------
  const workDays = datesBetween(yearAgo, addDays(today, -1)).filter((d) => weekdayIso(d) <= 5);
  let reports = 0;
  for (const p of everyone) {
    const rows = workDays
      .filter(() => random() < 0.85)
      .map((date) => ({
        employeeId: p.employee.id,
        workDate: date,
        status: 'SUBMITTED',
        summary: 'Work done',
        blockers: random() < 0.05 ? 'Waiting for input' : null,
        submittedAt: new Date(`${date}T17:00:00Z`),
        firstSubmittedAt: new Date(`${date}T17:00:00Z`),
        isLate: random() < 0.1,
        cutoffAt: new Date(`${addDays(date, 1)}T00:00:00Z`),
      }));
    await chunks(rows, 1000, async (part) => {
      const created = await DailyReport.bulkCreate(part);
      await DailyReportEntry.bulkCreate(
        created.map((r) => ({
          dailyReportId: r.id,
          workType: 'MEETING',
          description: 'Planning',
          minutesSpent: 60 * (1 + Math.floor(random() * 7)),
          sortOrder: 0,
        })),
      );
    });
    reports += rows.length;
  }
  console.log(`${reports} daily updates`);

  // ---------- Saved finished days ----------
  let saved = 0;
  for (;;) {
    const result = await freezeFinishedDays({ maxRows: 100000 });
    saved += result.saved;
    if (!result.more) break;
  }
  console.log(`${saved} saved days`);

  // ---------- Audit log ----------
  const audit = Array.from({ length: AUDIT_ROWS }, (_, i) => ({
    actorUserId: admin.user.id,
    action: pick(['TASK_CREATED', 'TASK_STATUS_CHANGED', 'DAILY_REPORT_SUBMITTED', 'LOGIN_SUCCEEDED']),
    resourceType: 'task',
    resourceId: String(pick(tasks).id),
    createdAt: new Date(Date.now() - (i % 360) * DAY),
  }));
  await chunks(audit, 5000, (rows) => AuditLog.bulkCreate(rows));

  console.log(
    `Done in ${Math.round((Date.now() - started) / 1000)} s. Sign in as perf.admin@example.com / perf.manager@example.com.`,
  );
  await sequelize.close();
}

await main();
