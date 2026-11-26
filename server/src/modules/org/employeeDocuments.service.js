import { Op } from 'sequelize';
import { sequelize, DocumentType, Employee, EmployeeDocument, User } from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { getEmployeeScope, isInScope } from '../../services/scope.service.js';
import { isRuleEnabled, notifyOnce, ruleTimings, usersWithPermission } from '../../services/notifications.service.js';
import { checkFile } from '../../services/attachments/fileTypes.js';
import { removeFile, saveFile } from '../../services/attachments/storage.js';
import { AppError } from '../../utils/AppError.js';
import { addDays, localDate } from '../../utils/workTime.js';

/**
 * Stage 11C — employee documents (rows 35, 36): a document centre per employee. HR uploads documents of any type
 * (approved straight away); the person uploads the types that allow it (waiting for HR review). A new version
 * points to the document it replaces; the old one stays in the history. Files are never deleted from disk:
 * removing hides the document and keeps it for the record.
 */

/** A document expiring within this many days is shown as "expiring soon". */
export const EXPIRY_WARNING_DAYS = 30;

const notFound = (what = 'Employee') => new AppError(404, 'NOT_FOUND', `${what} not found.`);
const invalid = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);
const today = () => localDate(new Date(), 'Asia/Kolkata');

/** HR sees people in their scope; everyone sees their own (with `employee_documents.view_own`). */
async function canSee(auth, employeeId) {
  if (Number(employeeId) === Number(auth.employee.id) && auth.permissions.has('employee_documents.view_own')) {
    return 'SELF';
  }
  if (!auth.permissions.has('employee_documents.view')) return null;
  return isInScope(await getEmployeeScope(auth), employeeId) ? 'HR' : null;
}
const canManage = (auth, view) => view === 'HR' && auth.permissions.has('employee_documents.manage');

/** What the person themselves may see: documents shared with them, and their own uploads. */
const visibleToSelf = (auth, d) => d.visibility === 'EMPLOYEE' || Number(d.uploadedByUserId) === Number(auth.user.id);

function expiryState(expiryDate, on = today()) {
  if (!expiryDate) return null;
  if (expiryDate < on) return 'EXPIRED';
  return expiryDate <= addDays(on, EXPIRY_WARNING_DAYS) ? 'EXPIRING' : 'VALID';
}

const presentType = (t) => ({
  id: Number(t.id),
  code: t.code,
  name: t.name,
  hrOnly: t.hrOnly,
  required: t.required,
  hasExpiry: t.hasExpiry,
  employeeCanUpload: t.employeeCanUpload,
});

function presentDocument(auth, d, view, supersededIds) {
  const own = Number(d.uploadedByUserId) === Number(auth.user.id);
  return {
    id: Number(d.id),
    documentType: d.documentType
      ? { id: Number(d.documentType.id), code: d.documentType.code, name: d.documentType.name }
      : null,
    title: d.title,
    issueDate: d.issueDate,
    expiryDate: d.expiryDate,
    expiryState: expiryState(d.expiryDate),
    visibility: d.visibility,
    reviewStatus: d.reviewStatus,
    replacesDocumentId: d.replacesDocumentId ? Number(d.replacesDocumentId) : null,
    superseded: supersededIds.has(Number(d.id)),
    originalName: d.originalName,
    mimeType: d.mimeType,
    byteSize: d.byteSize,
    uploadedBy: d.uploadedBy?.employee?.displayName ?? null,
    uploadedBySelf: own,
    createdAt: d.createdAt,
    canRemove: canManage(auth, view) || (view === 'SELF' && own && d.reviewStatus !== 'APPROVED'),
  };
}

const uploadedByInclude = () => ({
  model: User,
  as: 'uploadedBy',
  attributes: ['id'],
  include: [{ model: Employee, as: 'employee', attributes: ['id', 'displayName'] }],
});

/** Approved documents that a later approved version replaces. */
const supersededSet = (docs) =>
  new Set(
    docs
      .filter((d) => d.replacesDocumentId && d.reviewStatus === 'APPROVED' && !d.deletedAt)
      .map((d) => Number(d.replacesDocumentId)),
  );

/** The document centre of one employee, grouped by document type. */
export async function listDocuments(auth, employeeId) {
  const view = await canSee(auth, employeeId);
  const employee = view ? await Employee.findByPk(employeeId) : null;
  if (!employee) throw notFound();
  const [docs, types] = await Promise.all([
    EmployeeDocument.findAll({
      where: { employeeId, deletedAt: null },
      include: [{ model: DocumentType, as: 'documentType' }, uploadedByInclude()],
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
    }),
    DocumentType.findAll({ order: [['name', 'ASC']] }),
  ]);
  const superseded = supersededSet(docs);
  const visible = view === 'SELF' ? docs.filter((d) => visibleToSelf(auth, d)) : docs;
  const manage = canManage(auth, view);

  const groups = new Map();
  for (const t of types) {
    const shown = view === 'HR' ? true : !t.hrOnly;
    if (shown && t.status === 'ACTIVE') groups.set(Number(t.id), { type: presentType(t), current: [], history: [] });
  }
  for (const d of visible) {
    const key = Number(d.documentTypeId);
    if (!groups.has(key)) groups.set(key, { type: presentType(d.documentType), current: [], history: [] });
    const item = presentDocument(auth, d, view, superseded);
    const group = groups.get(key);
    if (d.reviewStatus === 'APPROVED' && !item.superseded) group.current.push(item);
    else group.history.push(item);
  }
  const list = [...groups.values()].filter((g) => g.current.length || g.history.length || g.type.required);
  const canUploadType = (t) =>
    t.status === 'ACTIVE' && (manage || (view === 'SELF' && t.employeeCanUpload && !t.hrOnly));
  return {
    employee: { id: Number(employee.id), displayName: employee.displayName, employeeCode: employee.employeeCode },
    view,
    canManage: manage,
    groups: list,
    missingRequired: list.filter((g) => g.type.required && !g.current.length).map((g) => g.type),
    uploadableTypes: types.filter(canUploadType).map(presentType),
  };
}

/** HR uploads any active type (approved straight away); the person uploads the types that allow it (pending). */
export async function uploadDocument(auth, employeeId, upload, body, req) {
  const view = await canSee(auth, employeeId);
  if (!view || !(await Employee.findByPk(employeeId))) throw notFound();
  const manage = canManage(auth, view);
  if (view === 'HR' && !manage) throw new AppError(403, 'FORBIDDEN', 'You cannot upload documents for this person.');

  const type = await DocumentType.findByPk(body.documentTypeId);
  if (!type || type.status !== 'ACTIVE') throw invalid('documentTypeId', 'Choose an active document type.');
  if (!manage && (type.hrOnly || !type.employeeCanUpload)) {
    throw invalid('documentTypeId', 'HR uploads this type of document.');
  }
  if (type.hasExpiry && !body.expiryDate) throw invalid('expiryDate', 'This document needs an expiry date.');
  if (!type.hasExpiry && body.expiryDate) throw invalid('expiryDate', 'This type of document has no expiry date.');
  if (body.issueDate && body.expiryDate && body.expiryDate < body.issueDate) {
    throw invalid('expiryDate', 'The expiry date cannot be before the issue date.');
  }
  if (!manage && body.visibility === 'HR_ONLY') throw invalid('visibility', 'Your own uploads are visible to you.');

  let replaces = null;
  if (body.replacesDocumentId) {
    replaces = await EmployeeDocument.findOne({
      where: { id: body.replacesDocumentId, employeeId, deletedAt: null },
    });
    if (!replaces || (view === 'SELF' && !visibleToSelf(auth, replaces))) {
      throw invalid('replacesDocumentId', 'The document to replace was not found.');
    }
    if (Number(replaces.documentTypeId) !== Number(type.id)) {
      throw invalid('replacesDocumentId', 'A new version must be of the same document type.');
    }
    if (replaces.reviewStatus !== 'APPROVED') {
      throw invalid('replacesDocumentId', 'Only an approved document can be replaced.');
    }
  }

  const visibility = type.hrOnly ? 'HR_ONLY' : manage ? (body.visibility ?? 'EMPLOYEE') : 'EMPLOYEE';
  const reviewStatus = manage ? 'APPROVED' : 'PENDING';
  const { mimeType, name } = await checkFile(upload.buffer, upload.originalname);
  const stored = await saveFile(upload.buffer);
  try {
    const doc = await sequelize.transaction(async (transaction) => {
      const created = await EmployeeDocument.create(
        {
          employeeId,
          documentTypeId: type.id,
          title: body.title ?? null,
          issueDate: body.issueDate ?? null,
          expiryDate: body.expiryDate ?? null,
          visibility,
          reviewStatus,
          replacesDocumentId: replaces?.id ?? null,
          storageKey: stored.storageKey,
          originalName: name,
          mimeType,
          byteSize: upload.buffer.length,
          checksum: stored.checksum,
          uploadedByUserId: auth.user.id,
        },
        { transaction },
      );
      await recordAudit(
        {
          ...auditContext(req),
          action: 'EMPLOYEE_DOCUMENT_UPLOADED',
          resourceType: 'employee',
          resourceId: employeeId,
          newValue: {
            documentId: Number(created.id),
            documentType: type.code,
            file: name,
            visibility,
            reviewStatus,
            replaces: replaces ? Number(replaces.id) : null,
          },
        },
        transaction,
      );
      return created;
    });
    if (reviewStatus === 'PENDING') await notifyReviewers(doc, type, auth);
    return { id: Number(doc.id), reviewStatus, ...(await listDocuments(auth, employeeId)) };
  } catch (error) {
    await removeFile(stored.storageKey).catch(() => {});
    throw error;
  }
}

async function findForUser(auth, documentId) {
  const doc = await EmployeeDocument.findOne({ where: { id: documentId, deletedAt: null } });
  if (!doc) throw notFound('Document');
  const view = await canSee(auth, doc.employeeId);
  if (!view || (view === 'SELF' && !visibleToSelf(auth, doc))) throw notFound('Document');
  return { doc, view };
}

/** A document the user may see (for download). */
export async function findDocument(auth, documentId) {
  return (await findForUser(auth, documentId)).doc;
}

/** HR approves or rejects a document the person uploaded; the reason for a rejection goes to the audit log. */
export async function reviewDocument(auth, documentId, { decision, reason }, req) {
  const { doc, view } = await findForUser(auth, documentId);
  if (!canManage(auth, view)) throw new AppError(403, 'FORBIDDEN', 'You cannot review documents for this person.');
  if (doc.reviewStatus !== 'PENDING')
    throw new AppError(409, 'WRONG_STATE', 'This document is not waiting for review.');
  if (decision === 'REJECT' && !reason) throw invalid('reason', 'Give the reason for rejecting.');
  const reviewStatus = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
  await sequelize.transaction(async (transaction) => {
    await doc.update({ reviewStatus }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: decision === 'APPROVE' ? 'EMPLOYEE_DOCUMENT_APPROVED' : 'EMPLOYEE_DOCUMENT_REJECTED',
        resourceType: 'employee',
        resourceId: doc.employeeId,
        newValue: { documentId: Number(doc.id), file: doc.originalName, reason: reason ?? null },
      },
      transaction,
    );
  });
  return listDocuments(auth, doc.employeeId);
}

/** HR removes any document; the person removes their own upload until it is approved. Kept on disk for the record. */
export async function removeDocument(auth, documentId, { reason }, req) {
  const { doc, view } = await findForUser(auth, documentId);
  const own = Number(doc.uploadedByUserId) === Number(auth.user.id);
  if (!canManage(auth, view) && !(view === 'SELF' && own && doc.reviewStatus !== 'APPROVED')) {
    throw new AppError(403, 'FORBIDDEN', 'You cannot remove this document.');
  }
  await sequelize.transaction(async (transaction) => {
    await doc.update({ deletedAt: new Date(), deletedByUserId: auth.user.id }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'EMPLOYEE_DOCUMENT_REMOVED',
        resourceType: 'employee',
        resourceId: doc.employeeId,
        oldValue: { documentId: Number(doc.id), file: doc.originalName },
        newValue: { reason },
      },
      transaction,
    );
  });
  return listDocuments(auth, doc.employeeId);
}

/** For HR: approved, current documents of active people in scope that have expired or expire within `days`. */
export async function listExpiring(auth, { days = EXPIRY_WARNING_DAYS } = {}) {
  const scope = await getEmployeeScope(auth);
  const on = today();
  const docs = await EmployeeDocument.findAll({
    where: {
      deletedAt: null,
      reviewStatus: 'APPROVED',
      expiryDate: { [Op.ne]: null, [Op.lte]: addDays(on, days) },
      ...(scope.all ? {} : { employeeId: scope.employeeIds }),
    },
    include: [
      { model: DocumentType, as: 'documentType', attributes: ['id', 'code', 'name'] },
      {
        model: Employee,
        as: 'employee',
        attributes: ['id', 'displayName', 'employeeCode', 'status'],
        where: { status: 'ACTIVE' },
      },
    ],
    order: [
      ['expiryDate', 'ASC'],
      ['id', 'ASC'],
    ],
    limit: 1000,
  });
  // Leave out documents already replaced by an approved newer version.
  const replaced = docs.length
    ? await EmployeeDocument.findAll({
        attributes: ['replacesDocumentId'],
        where: { replacesDocumentId: docs.map((d) => d.id), reviewStatus: 'APPROVED', deletedAt: null },
      })
    : [];
  const gone = new Set(replaced.map((r) => Number(r.replacesDocumentId)));
  return docs
    .filter((d) => !gone.has(Number(d.id)))
    .map((d) => ({
      id: Number(d.id),
      employee: {
        id: Number(d.employee.id),
        displayName: d.employee.displayName,
        employeeCode: d.employee.employeeCode,
      },
      documentType: { id: Number(d.documentType.id), code: d.documentType.code, name: d.documentType.name },
      title: d.title,
      expiryDate: d.expiryDate,
      expiryState: expiryState(d.expiryDate, on),
      originalName: d.originalName,
    }));
}

/* ---------------- Notifications (Stage 13A, row 36) ---------------- */

/** HR (who may manage this person's documents) is told that an upload waits for review. */
async function notifyReviewers(doc, type, auth) {
  if (!(await isRuleEnabled('DOCUMENT_REVIEW_WAITING'))) return;
  const users = (await usersWithPermission('employee_documents.manage', doc.employeeId)).filter(
    (id) => id !== Number(auth.user.id),
  );
  for (const recipientUserId of users) {
    await notifyOnce({
      recipientUserId,
      eventCode: 'DOCUMENT_REVIEW_WAITING',
      entityType: 'employee_documents',
      entityId: doc.employeeId,
      title: `${auth.employee.displayName} uploaded a ${type.name} for review`,
      body: doc.originalName,
      key: `document:${doc.id}:review:${recipientUserId}`,
    });
  }
}

/**
 * Daily (row 36): current, approved documents of active people that expire in exactly the rule's lead time
 * (default 30 days) or today. HR and — for documents they may see — the person are told, once per milestone.
 */
export async function remindExpiringDocuments({ now = new Date() } = {}) {
  const rule = await ruleTimings('DOCUMENT_EXPIRING');
  if (!rule.enabled) return { reminded: 0 };
  const on = localDate(now, 'Asia/Kolkata');
  const leadDays = Math.max(1, Math.round((rule.leadMinutes ?? 43200) / 1440));
  const soon = addDays(on, leadDays);
  const docs = await EmployeeDocument.findAll({
    where: { deletedAt: null, reviewStatus: 'APPROVED', expiryDate: [on, soon] },
    include: [
      { model: DocumentType, as: 'documentType', attributes: ['id', 'name'] },
      { model: Employee, as: 'employee', attributes: ['id', 'displayName', 'status'], where: { status: 'ACTIVE' } },
    ],
  });
  const replaced = docs.length
    ? new Set(
        (
          await EmployeeDocument.findAll({
            attributes: ['replacesDocumentId'],
            where: { replacesDocumentId: docs.map((d) => d.id), reviewStatus: 'APPROVED', deletedAt: null },
          })
        ).map((r) => Number(r.replacesDocumentId)),
      )
    : new Set();
  let reminded = 0;
  for (const doc of docs) {
    if (replaced.has(Number(doc.id))) continue;
    const today = doc.expiryDate === on;
    const when = today ? 'expires today' : `expires on ${doc.expiryDate}`;
    const milestone = today ? 'today' : `lead${leadDays}`;
    const hr = await usersWithPermission('employee_documents.manage', doc.employeeId);
    for (const recipientUserId of hr) {
      await notifyOnce({
        recipientUserId,
        eventCode: 'DOCUMENT_EXPIRING',
        entityType: 'employee_documents',
        entityId: doc.employeeId,
        title: `${doc.employee.displayName}: ${doc.documentType.name} ${when}`,
        body: doc.title ?? doc.originalName,
        key: `document:${doc.id}:expiring:${doc.expiryDate}:${milestone}:${recipientUserId}`,
      });
    }
    if (doc.visibility === 'EMPLOYEE') {
      const self = await User.findOne({ where: { employeeId: doc.employeeId, status: 'ACTIVE' } });
      if (self && !hr.includes(Number(self.id))) {
        await notifyOnce({
          recipientUserId: self.id,
          eventCode: 'DOCUMENT_EXPIRING',
          entityType: 'my_documents',
          entityId: doc.employeeId,
          title: `Your ${doc.documentType.name} ${when}`,
          body: 'Upload the renewed document on My profile, or give it to HR.',
          key: `document:${doc.id}:expiring:${doc.expiryDate}:${milestone}:${self.id}`,
        });
      }
    }
    reminded += 1;
  }
  return { reminded };
}
