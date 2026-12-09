import { Op } from 'sequelize';
import {
  Department,
  EmployeeEmploymentRecord,
  EntityHoliday,
  LeaveRequest,
  LeaveRequestDay,
} from '../../database/models/index.js';
import { addDays, datesBetween, localDate } from '../../utils/workTime.js';
import { deductionsFor } from './attendanceDeductions.js';
import { countedDays, periodOf, presentEmployee, presentEntity } from './attendanceSummary.service.js';
import { requireEntityAccess } from './hrms.service.js';
import { entityEmployees } from './schedule.service.js';

/**
 * The admin dashboard's "This month" block (dashboard enhancement, 2026-12-01): one entity, one month, counted the
 * same way as the attendance summary and deduction reports, so the dashboard and the reports always agree.
 *   totals      working, present, absent, leave, to-review and late days; missed minutes
 *   byDate      per date the people present / absent / on leave / to review / late (for the date pop-ups)
 *   top lists   most absent, most late, highest deduction (5 each)
 *   headcount   people in the month, joiners and leavers
 *   deductions  only for payroll users (payroll_runs.view): absence, time, total and how final the figures are
 */

const round2 = (n) => Math.round(n * 100) / 100;
const TOP = 5;
const isoWeekday = (date) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
const KEYS = ['workingDays', 'present', 'absent', 'leave', 'lateDays'];

export async function monthOverview(auth, { entityId, year, month }) {
  const entity = await requireEntityAccess(auth, entityId);
  const period = periodOf(entity, { year, month });
  const people = await entityEmployees(auth, entity, period.from, period.to);
  const { days, noShiftDays } = await countedDays(entity, people, period.from, period.countedTo);

  const employees = {};
  const totals = { workingDays: 0, present: 0, absent: 0, leave: 0, review: 0, lateDays: 0, missedMinutes: 0 };
  const byDate = new Map();
  const arrivals = {};
  // Stage 21E: check-ins on time, up to 15 minutes late and more than 15 minutes late (past the grace period).
  const punctuality = { onTime: 0, lateUnder15: 0, lateOver15: 0 };
  const perPerson = [];
  for (const { employee } of people) {
    const id = Number(employee.id);
    employees[id] = presentEmployee(employee);
    const mine = { id, absent: 0, lateDays: 0, present: 0, working: 0, leave: 0 };
    for (const d of days.get(id) ?? []) {
      // Arrival heatmap: weekday × hour of the first punch-in (local time of the entity).
      if (d.punchIn && !d.punchIn.includes('+')) {
        const key = `${isoWeekday(d.date)}|${Number(d.punchIn.slice(0, 2))}`;
        arrivals[key] = (arrivals[key] ?? 0) + 1;
      }
      if (d.punchIn) {
        if (d.lateMinutes <= 0) punctuality.onTime += 1;
        else if (d.lateMinutes <= 15) punctuality.lateUnder15 += 1;
        else punctuality.lateOver15 += 1;
      }
      const c = d.counts;
      for (const k of Object.keys(totals)) totals[k] = round2(totals[k] + (c[k] ?? 0));
      mine.absent = round2(mine.absent + c.absent);
      mine.present = round2(mine.present + c.present);
      mine.lateDays += c.lateDays;
      mine.working += c.workingDays;
      mine.leave = round2(mine.leave + c.leave);
      if (!byDate.has(d.date)) {
        byDate.set(d.date, {
          date: d.date,
          working: 0,
          present: [],
          absent: [],
          leave: [],
          review: [],
          late: [],
          off: 0,
        });
      }
      const day = byDate.get(d.date);
      if (c.workingDays) day.working += 1;
      else day.off += 1;
      if (c.present > 0) day.present.push(id);
      if (c.absent > 0) day.absent.push(id);
      if (c.leave > 0) day.leave.push(id);
      if (c.review > 0) day.review.push(id);
      if (c.lateDays > 0) day.late.push(id);
    }
    perPerson.push(mine);
  }
  const top = (key) =>
    perPerson
      .filter((p) => p[key] > 0)
      .sort((a, b) => b[key] - a[key])
      .slice(0, TOP)
      .map((p) => ({ employeeId: p.id, value: p[key] }));

  // Joiners and leavers: membership of this entity starting or ending inside the month.
  const inMonth = (date) => date && date >= period.from && date <= period.to;
  const headcount = {
    people: people.length,
    joiners: people.filter((p) => p.ranges.some((r) => inMonth(r.effectiveFrom))).map((p) => Number(p.employee.id)),
    leavers: people.filter((p) => p.ranges.some((r) => inMonth(r.effectiveTo))).map((p) => Number(p.employee.id)),
  };

  // By department: the employment record valid at the end of the month (or the latest one before it).
  const ids = people.map((p) => Number(p.employee.id));
  const records = ids.length
    ? await EmployeeEmploymentRecord.findAll({
        where: { entityId: entity.id, employeeId: ids, effectiveFrom: { [Op.lte]: period.to } },
        include: [{ model: Department, as: 'department', attributes: ['id', 'name'] }],
        order: [['effectiveFrom', 'ASC']],
      })
    : [];
  const deptOf = new Map();
  for (const r of records) deptOf.set(Number(r.employeeId), r.department ? r.department.name : null);
  const depts = new Map();
  for (const p of perPerson) {
    const name = deptOf.get(p.id) ?? 'No department';
    const d = depts.get(name) ?? { name, people: 0, working: 0, present: 0, absent: 0 };
    d.people += 1;
    d.working = round2(d.working + p.working);
    d.present = round2(d.present + p.present);
    d.absent = round2(d.absent + p.absent);
    depts.set(name, d);
  }
  const departments = [...depts.values()]
    .map((d) => ({ ...d, rate: d.working ? Math.round((d.present / d.working) * 100) : null }))
    .sort((a, b) => b.people - a.people);
  const perfect = perPerson.filter((p) => p.working > 0 && p.absent === 0 && p.lateDays === 0).map((p) => p.id);

  let deductions = null;
  const absenceBy = new Map();
  if (auth.permissions.has('payroll_runs.view') && period.countedTo >= period.from) {
    const monthKey = period.from.slice(0, 7);
    const found = await deductionsFor(
      entity,
      people.map((p) => Number(p.employee.id)),
      [monthKey],
      localDate(new Date(), entity.timezone),
    );
    const rows = [...found.entries()].map(([k, d]) => ({ employeeId: Number(k.split('|')[0]), ...d }));
    for (const r of rows) absenceBy.set(r.employeeId, { absence: r.absenceDeduction, basis: r.basis });
    const sum = (key) => round2(rows.reduce((s, r) => s + r[key], 0));
    deductions = {
      absence: sum('absenceDeduction'),
      time: sum('timeDeduction'),
      total: sum('totalDeduction'),
      basis: rows.some((r) => r.basis === 'FINAL')
        ? 'FINAL'
        : rows.some((r) => r.basis === 'ESTIMATE')
          ? 'ESTIMATE'
          : 'NO_SETUP',
      top: rows
        .filter((r) => r.totalDeduction > 0)
        .sort((a, b) => b.totalDeduction - a.totalDeduction)
        .slice(0, TOP)
        .map((r) => ({ employeeId: r.employeeId, value: r.totalDeduction })),
    };
  }

  // Last month, counted the same way, for the change chips.
  const prevMonth = Number(month) === 1 ? 12 : Number(month) - 1;
  const prevYear = Number(month) === 1 ? Number(year) - 1 : Number(year);
  const prevPeriod = periodOf(entity, { year: prevYear, month: prevMonth });
  const prevPeople = await entityEmployees(auth, entity, prevPeriod.from, prevPeriod.to);
  const prevDays = (await countedDays(entity, prevPeople, prevPeriod.from, prevPeriod.countedTo)).days;
  const previous = { workingDays: 0, present: 0, absent: 0, leave: 0, lateDays: 0, people: prevPeople.length };
  for (const list of prevDays.values()) {
    for (const d of list) for (const k of KEYS) previous[k] = round2(previous[k] + (d.counts[k] ?? 0));
  }
  previous.attendanceRate = previous.workingDays ? Math.round((previous.present / previous.workingDays) * 100) : null;

  // The next 14 days from today: approved leave per date and holidays (who will be away).
  const today = localDate(new Date(), entity.timezone);
  const horizon = addDays(today, 13);
  const [leaveDays, holidays] = await Promise.all([
    ids.length
      ? LeaveRequestDay.findAll({
          where: {
            employeeId: ids,
            leaveDate: { [Op.between]: [today, horizon] },
            active: true,
            units: { [Op.gt]: 0 },
          },
          attributes: ['employeeId', 'leaveDate'],
          include: [
            { model: LeaveRequest, as: 'request', attributes: [], where: { status: 'APPROVED', entityId: entity.id } },
          ],
        })
      : [],
    EntityHoliday.findAll({
      where: { entityId: entity.id, status: 'ACTIVE', holidayDate: { [Op.between]: [today, horizon] } },
    }),
  ]);
  const upcoming = datesBetween(today, horizon).map((date) => ({
    date,
    holiday: holidays.find((h) => h.holidayDate === date)?.name ?? null,
    leave: leaveDays.filter((l) => l.leaveDate === date).map((l) => Number(l.employeeId)),
  }));

  return {
    entity: presentEntity(entity),
    previous,
    arrivals,
    upcoming,
    year,
    month,
    ...period,
    noShiftDays,
    employees,
    totals,
    attendanceRate: totals.workingDays ? Math.round((totals.present / totals.workingDays) * 100) : null,
    punctuality,
    byDate: [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1)),
    topAbsent: top('absent'),
    topLate: top('lateDays'),
    headcount,
    departments,
    perfect,
    deductions,
    // Per employee, for the dashboard report card (dates come from byDate).
    perEmployee: perPerson.map((p) => ({
      employeeId: p.id,
      workingDays: p.working,
      present: p.present,
      absent: p.absent,
      leave: p.leave,
      lateDays: p.lateDays,
      absenceDeduction: deductions ? (absenceBy.get(p.id)?.absence ?? 0) : null,
    })),
  };
}
