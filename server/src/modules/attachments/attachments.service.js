import { sequelize, DailyReportAttachment, Employee, TaskAttachment, User } from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../../services/audit.service.js';
import { checkFile } from '../../services/attachments/fileTypes.js';
import { removeFile, saveFile } from '../../services/attachments/storage.js';
import {
  ownReportForFiles,
  presentFiles,
  readableReport,
  recordFileRevision,
  reportSnapshot,
} from '../dailyReports/dailyReports.service.js';
import { isClosed } from '../tasks/tasks.repository.js';
import { loadVisible, taskAbilities } from '../tasks/tasks.service.js';

/**
 * Attachments on tasks and daily reports (decisions D-103 … D-111). Every action first passes the same check as
 * opening the task or the report, so a file is never more visible than the thing it belongs to (D-107, D-108).
 */
export const MAX_TASK_FILES = 10;
export const MAX_REPORT_FILES = 5;

const notFound = () => new AppError(404, 'NOT_FOUND', 'File not found.');
const forbidden = (message) => new AppError(403, 'FORBIDDEN', message);
const isAdmin = (auth) => auth.role.code === 'ADMIN';
const audit = (req, entry, transaction) =>
  recordAudit({ actorUserId: req.auth.user.id, requestId: req.id, ...entry }, transaction);
const reasonRequired = () =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
    { field: 'reason', message: "Say why you remove someone else's file." },
  ]);

const UPLOADER = {
  model: User,
  as: 'uploadedBy',
  attributes: ['id'],
  include: [{ model: Employee, as: 'employee', attributes: ['displayName'] }],
};

/**
 * Stores the file on disk, then inserts its row with `create` inside a transaction; if anything fails after the
 * file was written, the file is removed again so nothing is left over.
 */
async function storeThen(buffer, insert) {
  const stored = await saveFile(buffer);
  try {
    return await insert(stored);
  } catch (error) {
    await removeFile(stored.storageKey).catch(() => {});
    throw error;
  }
}

// ---------- Tasks ----------

function presentTaskFile(auth, file, canAttach) {
  const own = Number(file.uploadedByUserId) === Number(auth.user.id);
  return {
    id: Number(file.id),
    name: file.originalName,
    mimeType: file.mimeType,
    byteSize: file.byteSize,
    createdAt: file.createdAt,
    uploadedBy: file.uploadedBy?.employee?.displayName ?? null,
    mine: own,
    // D-109: the uploader while they may still work on the task, or an Admin (with a reason if not theirs).
    canRemove: (own && canAttach) || isAdmin(auth),
  };
}

export async function listTaskFiles(auth, taskId) {
  const { can } = await taskAbilities(auth, taskId);
  const files = await TaskAttachment.findAll({
    where: { taskId, deletedAt: null },
    include: [UPLOADER],
    order: [['id', 'ASC']],
  });
  return {
    items: files.map((file) => presentTaskFile(auth, file, can.attach)),
    can: { attach: can.attach, max: MAX_TASK_FILES },
  };
}

export async function addTaskFile(auth, taskId, upload, req) {
  const { task, can } = await taskAbilities(auth, taskId);
  if (!can.attach) {
    if (isClosed(task.status)) {
      throw new AppError(409, 'TASK_CLOSED', 'This task is completed or cancelled. Reopen or restore it to add files.');
    }
    throw forbidden('You cannot add files to this task.');
  }
  const { mimeType, name } = await checkFile(upload?.buffer, upload?.originalname);
  if ((await TaskAttachment.count({ where: { taskId, deletedAt: null } })) >= MAX_TASK_FILES) {
    throw new AppError(409, 'TOO_MANY_FILES', `A task can have at most ${MAX_TASK_FILES} files.`);
  }
  const file = await storeThen(upload.buffer, ({ storageKey, checksum }) =>
    sequelize.transaction(async (transaction) => {
      const row = await TaskAttachment.create(
        {
          taskId,
          uploadedByUserId: auth.user.id,
          storageKey,
          originalName: name,
          mimeType,
          byteSize: upload.buffer.length,
          checksum,
        },
        { transaction },
      );
      await audit(
        req,
        {
          action: 'TASK_ATTACHMENT_ADDED',
          resourceType: 'task',
          resourceId: taskId,
          newValue: { file: name, byteSize: upload.buffer.length },
        },
        transaction,
      );
      return row;
    }),
  );
  return presentTaskFile(auth, await TaskAttachment.findByPk(file.id, { include: [UPLOADER] }), can.attach);
}

/** The file row, if the caller may see the task and the file belongs to it (and was not removed). */
export async function taskFileForDownload(auth, taskId, fileId) {
  await loadVisible(auth, taskId);
  const file = await TaskAttachment.findOne({ where: { id: fileId, taskId, deletedAt: null } });
  if (!file) throw notFound();
  return file;
}

export async function removeTaskFile(auth, taskId, fileId, { reason }, req) {
  const { task, can } = await taskAbilities(auth, taskId);
  const file = await TaskAttachment.findOne({ where: { id: fileId, taskId, deletedAt: null } });
  if (!file) throw notFound();
  const own = Number(file.uploadedByUserId) === Number(auth.user.id);
  if (!isAdmin(auth)) {
    if (!own) throw forbidden('Only the person who added a file, or an Admin, can remove it.');
    if (!can.attach) {
      throw isClosed(task.status)
        ? new AppError(409, 'TASK_CLOSED', 'This task is completed or cancelled. Reopen or restore it to remove files.')
        : forbidden('You cannot remove files from this task.');
    }
  } else if (!own && !reason) {
    throw reasonRequired();
  }
  await sequelize.transaction(async (transaction) => {
    await file.update({ deletedAt: new Date(), deletedByUserId: auth.user.id }, { transaction });
    await audit(
      req,
      {
        action: 'TASK_ATTACHMENT_REMOVED',
        resourceType: 'task',
        resourceId: taskId,
        oldValue: { file: file.originalName },
        reason: reason ?? null,
      },
      transaction,
    );
  });
}

// ---------- Daily reports ----------

/** Adds a file to the caller's own report of a date: the author only, while they may still edit it (D-109). */
export async function addReportFile(auth, date, upload, req) {
  const { mimeType, name } = await checkFile(upload?.buffer, upload?.originalname);
  await storeThen(upload.buffer, ({ storageKey, checksum }) =>
    sequelize.transaction(async (transaction) => {
      const { report, editable } = await ownReportForFiles(auth, date, { transaction });
      if (!editable) {
        throw new AppError(409, 'REPORT_LOCKED', 'The time to edit this report has ended. Files can no longer change.');
      }
      if ((report.attachments ?? []).length >= MAX_REPORT_FILES) {
        throw new AppError(409, 'TOO_MANY_FILES', `A daily update can have at most ${MAX_REPORT_FILES} files.`);
      }
      const before = reportSnapshot(report);
      await DailyReportAttachment.create(
        {
          dailyReportId: report.id,
          uploadedByUserId: auth.user.id,
          storageKey,
          originalName: name,
          mimeType,
          byteSize: upload.buffer.length,
          checksum,
        },
        { transaction },
      );
      await recordFileRevision({ auth, report, before, reason: `File added: ${name}` }, transaction);
      await audit(
        req,
        {
          action: 'DAILY_REPORT_ATTACHMENT_ADDED',
          resourceType: 'daily_report',
          resourceId: report.id,
          newValue: { workDate: report.workDate, file: name, byteSize: upload.buffer.length },
        },
        transaction,
      );
    }),
  );
  return listOwnReportFiles(auth, date);
}

async function listOwnReportFiles(auth, date) {
  const { report } = await ownReportForFiles(auth, date);
  return presentFiles(report);
}

/** The file row, if the caller may read the report (D-54: drafts only by their author) and the file is on it. */
export async function reportFileForDownload(auth, reportId, fileId) {
  await readableReport(auth, reportId);
  const file = await DailyReportAttachment.findOne({ where: { id: fileId, dailyReportId: reportId, deletedAt: null } });
  if (!file) throw notFound();
  return file;
}

/**
 * Removes a file from a report: its author while they may still edit it, or — on someone else's submitted report —
 * a person with daily_reports.correct (Admins), with a reason, as a correction (D-55, D-109).
 */
export async function removeReportFile(auth, reportId, fileId, { reason }, req) {
  await sequelize.transaction(async (transaction) => {
    const report = await readableReport(auth, reportId, { transaction });
    const file = (report.attachments ?? []).find((f) => Number(f.id) === Number(fileId));
    if (!file) throw notFound();
    const mine = Number(report.employeeId) === Number(auth.employee.id);
    if (mine) {
      const { editable } = await ownReportForFiles(auth, report.workDate, { transaction });
      if (!editable) {
        throw new AppError(409, 'REPORT_LOCKED', 'The time to edit this report has ended. Files can no longer change.');
      }
    } else {
      if (!auth.permissions.has('daily_reports.correct') || report.status !== 'SUBMITTED') {
        throw forbidden("You cannot remove files from someone else's report.");
      }
      if (!reason) throw reasonRequired();
    }
    const before = reportSnapshot(report);
    await DailyReportAttachment.update(
      { deletedAt: new Date(), deletedByUserId: auth.user.id },
      { where: { id: file.id }, transaction },
    );
    const why = reason ? `File removed: ${file.originalName} — ${reason}` : `File removed: ${file.originalName}`;
    await recordFileRevision({ auth, report, before, reason: why }, transaction);
    await audit(
      req,
      {
        action: 'DAILY_REPORT_ATTACHMENT_REMOVED',
        resourceType: 'daily_report',
        resourceId: report.id,
        oldValue: { workDate: report.workDate, file: file.originalName },
        reason: reason ?? null,
      },
      transaction,
    );
  });
}
