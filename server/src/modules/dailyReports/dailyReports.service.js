import { UniqueConstraintError } from 'sequelize';
import {
  sequelize,
  DailyComplianceDay,
  DailyReport,
  DailyReportAttachment,
  DailyReportEntry,
  DailyReportException,
  DailyReportRevision,
  Employee,
  Project,
  Role,
  Task,
  User,
} from '../../database/models/index.js';
import { MAX_DAY_MINUTES } from '../../database/models/dailyReports.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../../services/audit.service.js';
import { getEmployeeScope } from '../../services/scope.service.js';
import { addDays, daysBetween } from '../../utils/workTime.js';
import { isProjectVisible } from '../projects/projects.repository.js';
import { findTaskPage, isTaskVisible, loadTasks } from '../tasks/tasks.repository.js';
import { getCalendar, getPolicy } from './policy.service.js';
import { cutoffFor, editWindowEnd } from './workdays.js';
import { dayInfo, daysOf, employeeContext, loadDayRecords, summarize } from './compliance.js';
import { refreshSavedDays } from './freeze.service.js';
import { overseenIds } from './team.service.js';

const HISTORY_DAYS = 30;
const MAX_RANGE_DAYS = 92;
const RECENT_COMPLETED_DAYS = 14;

const notFound = () => new AppError(404, 'NOT_FOUND', 'Report not found.');
const fieldError = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);
const changedError = () =>
  new AppError(
    409,
    'REPORT_CHANGED',
    'This report was changed in another tab or window. Reload to see the latest version.',
  );
const audit = (req, entry, transaction) =>
  recordAudit(
    { actorUserId: req.auth.user.id, requestId: req.id, resourceType: 'daily_report', ...entry },
    transaction,
  );

/** Everything the rules need about the signed-in employee, loaded once per request. */
async function loadContext(auth) {
  const [calendar, policy, employee] = await Promise.all([
    getCalendar(),
    getPolicy(),
    Employee.findByPk(auth.employee.id),
  ]);
  if (!calendar) return { setup: false };
  return { setup: true, employee, ...employeeContext(calendar, policy, employee) };
}

const notSetUp = () =>
  new AppError(
    409,
    'CALENDAR_NOT_SET_UP',
    'Daily reporting is not set up yet. An Admin needs to set up the work calendar.',
  );

// ---------- Reading ----------

/** My days with their state (D-47), newest first: default the last 30 days up to today. */
export async function getMyDays(auth, { from, to }) {
  const ctx = await loadContext(auth);
  if (!ctx.setup) return { setup: false, days: [], summary: null };
  const last = to && to < ctx.today ? to : ctx.today;
  const first = from ?? addDays(last, -(HISTORY_DAYS - 1));
  if (first > last) return { setup: true, today: ctx.today, days: [], summary: summarize([]) };
  if (daysBetween(first, last) >= MAX_RANGE_DAYS) throw fieldError('from', `Choose at most ${MAX_RANGE_DAYS} days.`);

  const records = (await loadDayRecords([Number(auth.employee.id)], first, last)).get(Number(auth.employee.id));
  const days = daysOf(ctx, records, first, last);
  return { setup: true, today: ctx.today, start: ctx.start, required: ctx.required, days, summary: summarize(days) };
}

const TASK_ATTRS = ['id', 'taskNo', 'title', 'status'];
const PROJECT_ATTRS = ['id', 'projectCode', 'name'];

function loadReport(where, { transaction, lock } = {}) {
  return DailyReport.findOne({
    where,
    include: [
      {
        model: DailyReportEntry,
        as: 'entries',
        include: [
          { model: Task, as: 'task', attributes: TASK_ATTRS },
          { model: Project, as: 'project', attributes: PROJECT_ATTRS },
        ],
      },
      // Files that were not removed (D-103); removed ones stay in the table for the history only.
      { model: DailyReportAttachment, as: 'attachments', where: { deletedAt: null }, required: false },
    ],
    order: [[{ model: DailyReportEntry, as: 'entries' }, 'sortOrder', 'ASC']],
    transaction,
    lock,
  });
}

/** The report's content, used for the screen and for revision snapshots (before / after). */
function snapshot(report) {
  return {
    summary: report.summary,
    blockers: report.blockers,
    nextPlan: report.nextPlan,
    noWorkReason: report.noWorkReason,
    entries: (report.entries ?? [])
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((entry) => ({
        workType: entry.workType,
        task: entry.task
          ? { id: Number(entry.task.id), taskNo: entry.task.taskNo, title: entry.task.title, status: entry.task.status }
          : null,
        project: entry.project
          ? { id: Number(entry.project.id), projectCode: entry.project.projectCode, name: entry.project.name }
          : null,
        description: entry.description,
        minutesSpent: entry.minutesSpent,
        progressNote: entry.progressNote,
      })),
    // File names only: adding or removing a file after submitting is a revision like any edit (D-110).
    attachments: sortedFiles(report).map((file) => ({ id: Number(file.id), name: file.originalName })),
  };
}

const sortedFiles = (report) => (report.attachments ?? []).slice().sort((a, b) => Number(a.id) - Number(b.id));

/** The files of a report for the screen (the download link is built from the report and file ids). */
export const presentFiles = (report) =>
  sortedFiles(report).map((file) => ({
    id: Number(file.id),
    name: file.originalName,
    mimeType: file.mimeType,
    byteSize: file.byteSize,
    createdAt: file.createdAt,
  }));

function presentReport(report) {
  const content = snapshot(report);
  return {
    id: Number(report.id),
    workDate: report.workDate,
    status: report.status,
    ...content,
    attachments: presentFiles(report),
    noWork: report.noWorkReason !== null,
    totalMinutes: content.entries.reduce((sum, e) => sum + (e.minutesSpent ?? 0), 0),
    submittedAt: report.submittedAt,
    firstSubmittedAt: report.firstSubmittedAt,
    isLate: report.isLate,
    cutoffAt: report.cutoffAt,
    submitSource: report.submitSource,
    autoFilledAt: report.autoFilledAt,
    // Same order as content.entries: AUTO = added by the auto-fill and not changed since (D-144).
    entrySources: (report.entries ?? [])
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((entry) => entry.source),
    updatedAt: report.updatedAt,
  };
}

/** Identity of an entry's content: an AUTO entry the employee sent back unchanged stays AUTO (D-144). */
export const entryKey = (e) =>
  JSON.stringify([e.workType, Number(e.taskId) || null, e.description, e.minutesSpent ?? null, e.progressNote ?? null]);

/** One day for the Today / backfill screen: its state, the report (if any) and what may be done. */
async function buildDay(auth, ctx, date) {
  const [report, exception, frozen] = await Promise.all([
    loadReport({ employeeId: auth.employee.id, workDate: date }),
    DailyReportException.findOne({ where: { employeeId: auth.employee.id, workDate: date } }),
    DailyComplianceDay.findOne({ where: { employeeId: auth.employee.id, workDate: date } }),
  ]);
  const now = new Date();
  const submitted = report?.status === 'SUBMITTED';
  const editUntil = submitted ? editWindowEnd(ctx.policy, ctx.calendar, date) : null;
  const open = !submitted || now < editUntil;
  return {
    setup: true,
    today: ctx.today,
    ...dayInfo(ctx, date, report, exception, { now, frozen }),
    report: report ? presentReport(report) : null,
    cutoffAt: cutoffFor(ctx.policy, ctx.calendar, date),
    editUntil,
    policy: { requireMinutes: ctx.policy.requireMinutes },
    can: { edit: open, submit: open && !submitted, attach: open && auth.permissions.has('daily_reports.attach') },
  };
}

function assertDateAllowed(ctx, date) {
  if (date > ctx.today) throw fieldError('date', 'You cannot report for a future date.');
  if (date < ctx.start) throw fieldError('date', `Reports start on ${ctx.start}.`);
}

export async function getMyDay(auth, date) {
  const ctx = await loadContext(auth);
  if (!ctx.setup) return { setup: false, date };
  const day = date === 'today' ? ctx.today : date;
  assertDateAllowed(ctx, day);
  return buildDay(auth, ctx, day);
}

/**
 * Whether the caller may read this report: their own, or — with daily_reports.view — a **submitted** report
 * of someone they oversee (Admins everyone, Managers their reporting tree). Drafts stay private (D-54).
 */
async function canRead(auth, report) {
  if (Number(report.employeeId) === Number(auth.employee.id)) return true;
  if (!auth.permissions.has('daily_reports.view') || report.status !== 'SUBMITTED') return false;
  const ids = await overseenIds(auth);
  return !ids || ids.includes(Number(report.employeeId));
}

/** A report with its revisions; corrections by someone other than the author are marked (D-55). */
export async function getReport(auth, id) {
  const report = await loadReport({ id });
  if (!report || !(await canRead(auth, report))) throw notFound();
  const [revisions, owner, author] = await Promise.all([
    DailyReportRevision.findAll({
      where: { dailyReportId: id },
      include: [
        {
          model: User,
          as: 'actor',
          attributes: ['id'],
          include: [{ model: Employee, as: 'employee', attributes: ['displayName'] }],
        },
      ],
      order: [['revisionNo', 'DESC']],
    }),
    Employee.findByPk(report.employeeId, { attributes: ['id', 'displayName', 'employeeCode'] }),
    User.findOne({ where: { employeeId: report.employeeId }, attributes: ['id'] }),
  ]);
  const mine = Number(report.employeeId) === Number(auth.employee.id);
  return {
    ...presentReport(report),
    employee: { id: Number(owner.id), displayName: owner.displayName, employeeCode: owner.employeeCode },
    mine,
    can: {
      correct: report.status === 'SUBMITTED' && auth.permissions.has('daily_reports.correct'),
      // An Admin may remove a file from someone's report, with a reason (D-109, as a correction D-55).
      removeAttachments: !mine && report.status === 'SUBMITTED' && auth.permissions.has('daily_reports.correct'),
    },
    revisions: revisions.map((rev) => ({
      revisionNo: rev.revisionNo,
      changedAt: rev.changedAt,
      actor: rev.actor?.employee?.displayName ?? null,
      correction: Number(rev.actorUserId) !== Number(author?.id),
      changeReason: rev.changeReason,
      before: rev.beforeJson,
      after: rev.afterJson,
    })),
  };
}

// ---------- Files (attachments, D-103 … D-110) ----------

/**
 * The caller's own report for a date, for adding or removing files, and whether they may still change it: a
 * draft, or a submitted report inside the edit window (D-50, D-109). The draft must exist (saved once) first.
 */
export async function ownReportForFiles(auth, date, { transaction } = {}) {
  const ctx = await loadContext(auth);
  if (!ctx.setup) throw notSetUp();
  const day = date === 'today' ? ctx.today : date;
  assertDateAllowed(ctx, day);
  const report = await loadReport(
    { employeeId: auth.employee.id, workDate: day },
    { transaction, lock: transaction?.LOCK.UPDATE },
  );
  if (!report) throw new AppError(409, 'REPORT_NOT_SAVED', 'Save the draft first, then add files.');
  const editable = report.status !== 'SUBMITTED' || new Date() < editWindowEnd(ctx.policy, ctx.calendar, day);
  return { report, editable };
}

/** A report the caller may read (their own, or as D-54 allows); otherwise 404. */
export async function readableReport(auth, id, { transaction } = {}) {
  const report = await loadReport({ id }, { transaction, lock: transaction?.LOCK.UPDATE });
  if (!report || !(await canRead(auth, report))) throw notFound();
  return report;
}

/**
 * After a file was added to or removed from a SUBMITTED report: a revision with the before and after versions,
 * as for any edit (D-50) or Admin correction (D-55). Drafts have no revisions.
 */
export async function recordFileRevision({ auth, report, before, reason }, transaction) {
  if (report.status !== 'SUBMITTED') return;
  const after = snapshot(await loadReport({ id: report.id }, { transaction }));
  const last = await DailyReportRevision.max('revisionNo', { where: { dailyReportId: report.id }, transaction });
  await DailyReportRevision.create(
    {
      dailyReportId: report.id,
      actorUserId: auth.user.id,
      revisionNo: (last ?? 0) + 1,
      changeReason: reason,
      beforeJson: before,
      afterJson: after,
    },
    { transaction },
  );
}

export { snapshot as reportSnapshot };

/** The report author as the rules see them (role scope), so corrections check *their* tasks and projects. */
async function authorAuth(employeeId) {
  const user = await User.findOne({
    where: { employeeId },
    include: [{ model: Role, as: 'roles', attributes: ['code', 'dataScope'] }],
  });
  const role = user?.roles?.[0];
  return { employee: { id: Number(employeeId) }, role: { code: role?.code, dataScope: role?.dataScope ?? 'SELF' } };
}

/** The author's tasks for the correction form (same list the author sees, D-52). */
export async function getAuthorTaskOptions(auth, id) {
  const report = await DailyReport.findByPk(id, { attributes: ['id', 'employeeId', 'status'] });
  if (!report || report.status !== 'SUBMITTED') throw notFound();
  return getTaskOptions(await authorAuth(report.employeeId));
}

/**
 * Tasks for the entry picker (D-52): assigned to me, open or completed in the last 14 days. Not tasks waiting for
 * approval: nobody works on them yet (D-122).
 */
export async function getTaskOptions(auth) {
  const scope = await getEmployeeScope(auth);
  const now = new Date();
  const base = { scope, viewerEmployeeId: auth.employee.id, assigneeIds: [Number(auth.employee.id)], now };
  const [open, done] = await Promise.all([
    findTaskPage({ ...base, status: 'active' }, { sort: 'dueAt', order: 'asc', limit: 100, offset: 0 }),
    findTaskPage(
      { ...base, status: 'COMPLETED', completedFrom: new Date(now.getTime() - RECENT_COMPLETED_DAYS * 86400000) },
      { sort: 'completedAt', order: 'desc', limit: 50, offset: 0 },
    ),
  ]);
  const tasks = await loadTasks([...open.ids, ...done.ids]);
  return tasks.map((task) => ({
    id: Number(task.id),
    taskNo: task.taskNo,
    title: task.title,
    status: task.status,
    project: task.project ? { id: Number(task.project.id), projectCode: task.project.projectCode } : null,
  }));
}

// ---------- Saving and submitting ----------

/** Checks every entry and fills in the project of task entries (D-48, D-52). */
async function resolveEntries(auth, entries, { transaction }) {
  const scope = await getEmployeeScope(auth);
  const resolved = [];
  for (const [index, entry] of entries.entries()) {
    const field = (name) => `entries.${index}.${name}`;
    let projectId = entry.projectId ?? null;
    let taskId = null;
    if (entry.workType === 'TASK') {
      if (!entry.taskId) throw fieldError(field('taskId'), 'Choose a task.');
      if (!(await isTaskVisible(scope, auth.employee.id, entry.taskId))) {
        throw fieldError(field('taskId'), 'Choose a task you can see.');
      }
      const task = await Task.findByPk(entry.taskId, { transaction });
      // Nobody works on a task before it is approved (D-122).
      if (task.status === 'PENDING_APPROVAL') {
        throw fieldError(field('taskId'), `${task.taskNo} is still waiting for approval.`);
      }
      taskId = Number(task.id);
      projectId = task.projectId ? Number(task.projectId) : null;
    } else {
      if (entry.taskId) throw fieldError(field('taskId'), 'Only task entries can have a task.');
      if (entry.workType === 'PROJECT' && !projectId) throw fieldError(field('projectId'), 'Choose a project.');
      if (projectId && !(await isProjectVisible(scope, projectId))) {
        throw fieldError(field('projectId'), 'Choose a project you can see.');
      }
    }
    resolved.push({
      workType: entry.workType,
      taskId,
      projectId,
      description: entry.description ?? '',
      minutesSpent: entry.minutesSpent ?? null,
      progressNote: entry.progressNote ?? null,
      sortOrder: index,
    });
  }
  const total = resolved.reduce((sum, e) => sum + (e.minutesSpent ?? 0), 0);
  if (total > MAX_DAY_MINUTES) throw fieldError('entries', 'The time spent adds up to more than 24 hours.');
  return resolved;
}

/** What a submitted report must contain (DAY-004): real entries, or "no work" with a reason. */
function assertSubmittable(input, entries, policy) {
  if (input.noWork) {
    if (entries.length > 0) throw fieldError('noWork', 'Remove the entries, or untick "No work to report".');
    if (!input.noWorkReason) throw fieldError('noWorkReason', 'Say why there is no work to report.');
    return;
  }
  if (entries.length === 0) {
    throw fieldError('entries', 'Add at least one entry, or tick "No work to report" and say why.');
  }
  entries.forEach((entry, index) => {
    if (!entry.description.trim()) throw fieldError(`entries.${index}.description`, 'Describe the work.');
    if (policy.requireMinutes && entry.minutesSpent === null) {
      throw fieldError(`entries.${index}.minutesSpent`, 'Enter the time spent.');
    }
  });
}

/**
 * Saves the report for one date (creating the draft if needed) and optionally submits it.
 * Once submitted, a save is an edit inside the window and stores a revision (D-50).
 */
export async function saveMyDay(auth, date, input, { submit }, req) {
  const ctx = await loadContext(auth);
  if (!ctx.setup) throw notSetUp();
  assertDateAllowed(ctx, date);

  try {
    await sequelize.transaction(async (transaction) => {
      const existing = await loadReport(
        { employeeId: auth.employee.id, workDate: date },
        { transaction, lock: transaction.LOCK.UPDATE },
      );
      // Optimistic check: the caller must have seen the latest version (two tabs, D-50).
      if (existing && (!input.updatedAt || new Date(input.updatedAt).getTime() !== existing.updatedAt.getTime())) {
        throw changedError();
      }
      const wasSubmitted = existing?.status === 'SUBMITTED';
      const now = new Date();
      if (wasSubmitted && now >= editWindowEnd(ctx.policy, ctx.calendar, date)) {
        throw new AppError(
          409,
          'REPORT_LOCKED',
          'The time to edit this report has ended. Ask an Admin if it needs a correction.',
        );
      }

      const entries = await resolveEntries(auth, input.entries ?? [], { transaction });
      if (submit || wasSubmitted) assertSubmittable(input, entries, ctx.policy);

      const header = {
        summary: input.summary ?? null,
        blockers: input.blockers ?? null,
        nextPlan: input.nextPlan ?? null,
        noWorkReason: input.noWork ? input.noWorkReason : null,
      };
      const before = existing ? snapshot(existing) : null;

      const report =
        existing ??
        (await DailyReport.create({ employeeId: auth.employee.id, workDate: date, ...header }, { transaction }));
      const autoKeys = new Set(
        (existing?.entries ?? []).filter((e) => e.source === 'AUTO').map((e) => entryKey(e)),
      );
      await DailyReportEntry.destroy({ where: { dailyReportId: report.id }, transaction });
      await DailyReportEntry.bulkCreate(
        entries.map((entry) => ({
          ...entry,
          source: autoKeys.has(entryKey(entry)) ? 'AUTO' : 'MANUAL',
          dailyReportId: report.id,
        })),
        { transaction },
      );

      if (submit && !wasSubmitted) {
        // First submission: lateness and the cutoff that applied are stored and never recalculated (D-49).
        const cutoffAt = cutoffFor(ctx.policy, ctx.calendar, date);
        await report.update(
          { ...header, status: 'SUBMITTED', submittedAt: now, firstSubmittedAt: now, cutoffAt, isLate: now > cutoffAt },
          { transaction },
        );
        await audit(
          req,
          {
            action: 'DAILY_REPORT_SUBMITTED',
            resourceId: report.id,
            newValue: { workDate: date, late: now > cutoffAt },
          },
          transaction,
        );
        // A report for a day that is already saved (written late): Missing becomes Late (D-70).
        await refreshSavedDays({ employeeId: auth.employee.id, dates: [date], source: 'LATE_REPORT', transaction });
        return;
      }

      // Model.update always sets updated_at, even when only the entries changed, so other tabs notice.
      await DailyReport.update(header, { where: { id: report.id }, transaction });

      if (wasSubmitted) {
        const after = snapshot(await loadReport({ id: report.id }, { transaction }));
        if (JSON.stringify(after) === JSON.stringify(before)) return;
        const last = await DailyReportRevision.max('revisionNo', { where: { dailyReportId: report.id }, transaction });
        await DailyReportRevision.create(
          {
            dailyReportId: report.id,
            actorUserId: auth.user.id,
            revisionNo: (last ?? 0) + 1,
            changeReason: input.changeReason ?? null,
            beforeJson: before,
            afterJson: after,
          },
          { transaction },
        );
        await report.update({ submittedAt: now }, { transaction });
        await audit(
          req,
          {
            action: 'DAILY_REPORT_EDITED',
            resourceId: report.id,
            newValue: { workDate: date },
            reason: input.changeReason ?? null,
          },
          transaction,
        );
      }
    });
  } catch (error) {
    // Two first saves of the same day at once: the unique key (employee, date) stops the second one.
    if (error instanceof UniqueConstraintError) throw changedError();
    throw error;
  }
  return buildDay(auth, ctx, date);
}

/**
 * Admin correction of a submitted report (D-3, D-55), at any time and with a required reason. Saved as a
 * revision by the Admin; never changes the work date, the submission time or the late flag.
 */
export async function correctReport(auth, id, input, req) {
  if (!input.changeReason) throw fieldError('changeReason', 'Say why the report is corrected.');
  const policy = await getPolicy();
  const author = await authorAuth((await DailyReport.findByPk(id, { attributes: ['employeeId'] }))?.employeeId ?? 0);

  await sequelize.transaction(async (transaction) => {
    const report = await loadReport({ id }, { transaction, lock: transaction.LOCK.UPDATE });
    if (!report || !(await canRead(auth, report))) throw notFound();
    if (report.status !== 'SUBMITTED') {
      throw new AppError(409, 'REPORT_NOT_SUBMITTED', 'Only submitted reports can be corrected.');
    }
    if (!input.updatedAt || new Date(input.updatedAt).getTime() !== report.updatedAt.getTime()) throw changedError();

    // Tasks and projects are checked against what the author can see (blueprint integrity rule).
    const entries = await resolveEntries(author, input.entries ?? [], { transaction });
    assertSubmittable(input, entries, policy);
    const before = snapshot(report);
    await DailyReportEntry.destroy({ where: { dailyReportId: report.id }, transaction });
    await DailyReportEntry.bulkCreate(
      entries.map((entry) => ({ ...entry, dailyReportId: report.id })),
      { transaction },
    );
    await DailyReport.update(
      {
        summary: input.summary ?? null,
        blockers: input.blockers ?? null,
        nextPlan: input.nextPlan ?? null,
        noWorkReason: input.noWork ? input.noWorkReason : null,
      },
      { where: { id: report.id }, transaction },
    );
    const after = snapshot(await loadReport({ id: report.id }, { transaction }));
    if (JSON.stringify(after) === JSON.stringify(before)) {
      throw fieldError('changeReason', 'Nothing was changed.');
    }
    const last = await DailyReportRevision.max('revisionNo', { where: { dailyReportId: report.id }, transaction });
    await DailyReportRevision.create(
      {
        dailyReportId: report.id,
        actorUserId: auth.user.id,
        revisionNo: (last ?? 0) + 1,
        changeReason: input.changeReason,
        beforeJson: before,
        afterJson: after,
      },
      { transaction },
    );
    await audit(
      req,
      {
        action: 'DAILY_REPORT_CORRECTED',
        resourceId: report.id,
        newValue: { workDate: report.workDate, employeeId: Number(report.employeeId) },
        reason: input.changeReason,
      },
      transaction,
    );
  });
  return getReport(auth, id);
}
