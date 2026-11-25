import { Op } from 'sequelize';
import { LeaveRequest, LeaveRequestDay, LeaveType } from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';
import { addDays, datesBetween, daysBetween } from '../../utils/workTime.js';
import { requireEntityAccess } from '../hrms/hrms.service.js';
import { entityEmployees } from '../hrms/schedule.service.js';
import { yearTotals } from './leaveBalances.service.js';
import { listTeam } from './leaveRequests.service.js';

/**
 * Leave calendar and reports (spreadsheet rows 121, 176): who is away when, the balance and usage per person and
 * leave type (from the ledger), and the register of requests. People in the viewer's scope only.
 */

const monthRange = (month) => {
  const [y, m] = month.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  return { from: `${month}-01`, to: addDays(next, -1) };
};

/** People × days of a month with their approved and pending leave (row 121, team absences). */
export async function getLeaveCalendar(auth, { entityId, month }) {
  const entity = await requireEntityAccess(auth, entityId);
  const { from, to } = monthRange(month);
  const people = await entityEmployees(auth, entity, from, to);
  const ids = people.map((p) => Number(p.employee.id));
  const days = ids.length
    ? await LeaveRequestDay.findAll({
        where: { employeeId: ids, leaveDate: { [Op.between]: [from, to] }, active: true, units: { [Op.gt]: 0 } },
        include: [
          {
            model: LeaveRequest,
            as: 'request',
            attributes: ['id', 'requestNo', 'status', 'entityId', 'leaveTypeId'],
            where: { entityId: entity.id, status: ['PENDING', 'APPROVED'] },
            include: [{ model: LeaveType, as: 'leaveType', attributes: ['code', 'name'] }],
          },
        ],
      })
    : [];
  const byKey = new Map();
  for (const d of days) {
    const key = `${d.employeeId}|${d.leaveDate}`;
    const list = byKey.get(key) ?? [];
    list.push({
      requestId: Number(d.request.id),
      requestNo: d.request.requestNo,
      code: d.request.leaveType.code,
      name: d.request.leaveType.name,
      part: d.part,
      status: d.request.status,
    });
    byKey.set(key, list);
  }
  const dates = datesBetween(from, to);
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    month,
    dates,
    rows: people.map(({ employee }) => ({
      employee: { id: Number(employee.id), displayName: employee.displayName, employeeCode: employee.employeeCode },
      days: dates.map((date) => ({ date, leave: byKey.get(`${employee.id}|${date}`) ?? [] })),
    })),
  };
}

/** Opening, carried, credited, adjusted, used, expired and closing per person and leave type (row 176). */
export async function balanceReport(auth, { entityId, year }) {
  const entity = await requireEntityAccess(auth, entityId);
  const people = await entityEmployees(auth, entity, `${year}-01-01`, `${year}-12-31`);
  const types = await LeaveType.findAll({ where: { entityId: entity.id }, order: [['code', 'ASC']] });
  const totals = await yearTotals(
    entity.id,
    people.map((p) => Number(p.employee.id)),
    year,
  );
  const pending = await LeaveRequest.findAll({
    attributes: ['employeeId', 'leaveTypeId', 'units'],
    where: { entityId: entity.id, status: 'PENDING', fromDate: { [Op.between]: [`${year}-01-01`, `${year}-12-31`] } },
  });
  const pendingBy = new Map();
  for (const p of pending) {
    const key = `${p.employeeId}|${p.leaveTypeId}`;
    pendingBy.set(key, (pendingBy.get(key) ?? 0) + p.units);
  }
  const rows = [];
  for (const { employee } of people) {
    for (const type of types) {
      const t = totals.get(`${employee.id}|${type.id}`);
      if (!t && type.status !== 'ACTIVE') continue;
      const v = t ?? { opening: 0, carriedForward: 0, accrued: 0, adjusted: 0, used: 0, expired: 0, balance: 0 };
      const waiting = pendingBy.get(`${employee.id}|${type.id}`) ?? 0;
      rows.push({
        employeeId: Number(employee.id),
        employeeCode: employee.employeeCode,
        employeeName: employee.displayName,
        leaveType: type.name,
        leaveCode: type.code,
        opening: v.opening,
        carriedForward: v.carriedForward,
        accrued: v.accrued,
        adjusted: v.adjusted,
        taken: -v.used,
        expired: -v.expired,
        balance: v.balance,
        pending: waiting,
        available: Math.round((v.balance - waiting) * 100) / 100,
      });
    }
  }
  return { entity: { id: Number(entity.id), code: entity.code, name: entity.name }, year, rows };
}

/** The register of leave requests in a period, flattened for Excel (row 121). */
export async function registerRows(auth, { entityId, from, to, status }) {
  if (to < from)
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
      { field: 'to', message: 'The end date cannot be before the start date.' },
    ]);
  if (daysBetween(from, to) > 366) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
      { field: 'to', message: 'Choose at most a year.' },
    ]);
  }
  const requests = await listTeam(auth, { entityId, from, to, status });
  return requests.map((r) => ({
    requestNo: r.requestNo,
    employeeCode: r.employee.employeeCode,
    employeeName: r.employee.displayName,
    leaveType: r.leaveType?.name ?? '',
    fromDate: r.fromDate,
    fromPart: r.fromPart === 'SECOND_HALF' ? 'Second half' : '',
    toDate: r.toDate,
    toPart: r.toPart === 'FIRST_HALF' ? 'First half' : '',
    units: r.units,
    paid: r.isPaid ? 'Paid' : 'Unpaid',
    status: r.status,
    approver: r.approver ?? '',
    reason: r.reason,
    decisionRemark: r.decisionRemark ?? r.cancelReason ?? '',
  }));
}

export const BALANCE_COLUMNS = [
  ['employeeCode', 'Code'],
  ['employeeName', 'Name'],
  ['leaveType', 'Leave type'],
  ['opening', 'Opening'],
  ['carriedForward', 'Carried'],
  ['accrued', 'Credited'],
  ['adjusted', 'Adjusted'],
  ['taken', 'Taken'],
  ['expired', 'Expired'],
  ['balance', 'Balance'],
  ['pending', 'Waiting'],
  ['available', 'Available'],
];
export const REGISTER_COLUMNS = [
  ['requestNo', 'Request'],
  ['employeeCode', 'Code'],
  ['employeeName', 'Name'],
  ['leaveType', 'Leave type'],
  ['fromDate', 'From'],
  ['fromPart', 'From part'],
  ['toDate', 'To'],
  ['toPart', 'To part'],
  ['units', 'Days'],
  ['paid', 'Paid'],
  ['status', 'Status'],
  ['approver', 'Decided by'],
  ['reason', 'Reason'],
  ['decisionRemark', 'Remark'],
];
