import { BiometricDevice, Employee, EmployeeBiometricId } from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';

/**
 * Employee data sync for the attendance collector (pull-based; the collector stays outbound-only).
 *
 * Scope: only employees who have (or had) a device user ID on a device this collector owns.
 * Change detection: an employee's `changedAt` is the latest `updated_at` of the employee row and of its mappings on
 * this collector's devices. Mappings are never deleted (they end with `effective_to`), and employees are deactivated
 * (status INACTIVE), never deleted, so every new, changed and deactivated employee shows up through timestamps alone.
 * Paging is keyset-based on (changedAt, employeeId), so no row is sent twice or skipped between pages.
 */

export const DEFAULT_LIMIT = 200;
export const MAX_LIMIT = 500;
/** Changes younger than this are held back to the next call, so a transaction still committing is never skipped. */
export const SETTLE_MS = 2000;

/** Opaque cursor: base64url of "<changedAt ms>.<employee id>". */
export function encodeCursor(ms, id) {
  return Buffer.from(`${ms}.${id}`, 'utf8').toString('base64url');
}

export function decodeCursor(cursor) {
  const text = Buffer.from(cursor, 'base64url').toString('utf8');
  const m = /^(\d{1,15})\.(\d{1,20})$/.exec(text);
  if (!m)
    throw new AppError(400, 'INVALID_CURSOR', 'The sync cursor is not valid; start a full sync without a cursor.');
  return { ms: Number(m[1]), id: BigInt(m[2]) };
}

const today = () => new Date().toISOString().slice(0, 10);
const isCurrent = (m, date) => m.effectiveFrom <= date && (m.effectiveTo == null || m.effectiveTo >= date);
const time = (d) => new Date(d).getTime();

/** Every employee in this collector's scope with its mappings and changedAt (ms). */
async function scopedEmployees(collector) {
  const devices = await BiometricDevice.findAll({ where: { collectorId: collector.id } });
  if (devices.length === 0) return [];
  const codeOf = new Map(devices.map((d) => [String(d.id), d.code]));
  const mappings = await EmployeeBiometricId.findAll({ where: { deviceId: devices.map((d) => d.id) } });
  const byEmployee = new Map();
  for (const m of mappings) {
    const key = String(m.employeeId);
    if (!byEmployee.has(key)) byEmployee.set(key, []);
    byEmployee.get(key).push(m);
  }
  if (byEmployee.size === 0) return [];
  const employees = await Employee.findAll({ where: { id: [...byEmployee.keys()] } });
  return employees.map((e) => {
    const own = byEmployee.get(String(e.id));
    const changedAt = Math.max(time(e.updatedAt), ...own.map((m) => time(m.updatedAt)));
    return { employee: e, mappings: own, changedAt, codeOf };
  });
}

function present({ employee, mappings, changedAt, codeOf }) {
  const date = today();
  const devices = mappings
    .map((m) => ({
      deviceCode: codeOf.get(String(m.deviceId)),
      deviceUserId: m.deviceUserId,
      effectiveFrom: m.effectiveFrom,
      effectiveTo: m.effectiveTo ?? null,
      active: isCurrent(m, date),
    }))
    .sort((a, b) => a.deviceCode.localeCompare(b.deviceCode) || a.effectiveFrom.localeCompare(b.effectiveFrom));
  const enrolled = employee.status === 'ACTIVE' && devices.some((d) => d.active);
  return {
    employeeCode: employee.employeeCode,
    displayName: employee.displayName,
    firstName: employee.firstName,
    lastName: employee.lastName,
    status: employee.status,
    // UPSERT = keep/refresh on the device; REMOVE = deactivated or no current device ID on this collector.
    action: enrolled ? 'UPSERT' : 'REMOVE',
    devices,
    changedAt: new Date(changedAt).toISOString(),
  };
}

/**
 * One page of employees for the collector. Without a cursor it is a full snapshot (page by page);
 * with a cursor only employees changed after it.
 */
export async function listEmployeesForCollector(collector, { cursor, limit = DEFAULT_LIMIT } = {}) {
  const after = cursor ? decodeCursor(cursor) : null;
  const serverTime = new Date();
  const ceiling = serverTime.getTime() - SETTLE_MS;
  const rows = (await scopedEmployees(collector))
    .filter((r) => r.changedAt <= ceiling)
    .filter((r) => !after || r.changedAt > after.ms || (r.changedAt === after.ms && BigInt(r.employee.id) > after.id))
    .sort((a, b) => a.changedAt - b.changedAt || (BigInt(a.employee.id) < BigInt(b.employee.id) ? -1 : 1));
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  // With nothing new the cursor stays where it was (or starts at "nothing yet" for an empty first sync).
  const nextCursor = last ? encodeCursor(last.changedAt, last.employee.id) : (cursor ?? encodeCursor(0, 0));
  return {
    data: page.map(present),
    meta: {
      fullSync: !cursor,
      count: page.length,
      hasMore: rows.length > page.length,
      nextCursor,
      serverTime: serverTime.toISOString(),
    },
  };
}

/** For the heartbeat: the newest change in this collector's scope, so the collector knows when to pull. */
export async function employeeSyncSignal(collector) {
  const rows = await scopedEmployees(collector);
  const latest = rows.reduce((max, r) => Math.max(max, r.changedAt), 0);
  return { latestChangeAt: latest ? new Date(latest).toISOString() : null, scopeCount: rows.length };
}
