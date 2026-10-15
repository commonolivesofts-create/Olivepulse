import { AuditLog } from '../database/models/index.js';

/**
 * Writes one append-only audit record. Pass the transaction of the change being audited,
 * so the change and its audit row are saved together or not at all.
 *
 * @param {{
 *   actorUserId?: number|string|null,
 *   action: string,
 *   resourceType: string,
 *   resourceId?: number|string|null,
 *   oldValue?: object|null,
 *   newValue?: object|null,
 *   reason?: string|null,
 *   requestId?: string|null,
 * }} entry
 * @param {import('sequelize').Transaction} [transaction]
 */
export function recordAudit(entry, transaction) {
  return AuditLog.create(
    {
      actorUserId: entry.actorUserId ?? null,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId == null ? null : String(entry.resourceId),
      oldValueJson: entry.oldValue ?? null,
      newValueJson: entry.newValue ?? null,
      reason: entry.reason ?? null,
      requestId: entry.requestId ?? null,
    },
    { transaction },
  );
}

/** Builds the audit fields that come from the current request (actor and request ID). */
export function auditContext(req) {
  return { actorUserId: req.auth?.user.id ?? null, requestId: req.id ?? null };
}
