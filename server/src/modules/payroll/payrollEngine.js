/**
 * Monthly payroll for one person (rows 152–154). Pure function: everything it needs is passed in, nothing is read
 * from the database, so the same inputs always give the same lines.
 *
 * It never calculates attendance: it reads the payable units and the late / early / short minutes the attendance
 * engine already stored for each day (row 152: no second attendance policy engine).
 *
 * Decision 1 (loss of pay): earnings are shown at their full monthly amount; days not paid are separate "Loss of
 * pay" deduction lines with their dates. Statutory bases use the earned amounts (after loss of pay).
 */
import { calculateStructure, round2 } from './salaryFormula.js';

const PENALTY_LABELS = { LATE: 'Late arrival', EARLY: 'Early departure', SHORT_HOURS: 'Short hours' };
const MINUTES_FIELD = { LATE: 'lateMinutes', EARLY: 'earlyMinutes', SHORT_HOURS: 'shortMinutes' };
const LOP_LABELS = {
  ABSENT: 'Loss of pay — absent',
  UNPAID_LEAVE: 'Loss of pay — unpaid leave',
  UNPAID_HOLIDAY: 'Loss of pay — unpaid holiday',
  NOT_EMPLOYED: 'Loss of pay — not employed',
};
const NON_WORKING = ['WEEK_OFF', 'HOLIDAY'];
const PROFILE_FLAG = { PF: 'pfApplicable', ESIC: 'esicApplicable', PT: 'ptApplicable' };

export function datesBetween(from, to) {
  const out = [];
  for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

const units = (n) => Math.round(n * 100) / 100;
const fmtDays = (n) => `${units(n)} day${units(n) === 1 ? '' : 's'}`;

/**
 * @param {object} input
 * @param {{ fromDate: string, toDate: string, monthNumber: number }} input.period
 * @param {{ divisorMethod: string, fixedDivisor: number|null, rounding: string }} input.setting
 * @param {{ assignmentId: number, fromDate: string, toDate: string, baseAmount: number,
 *           lines: { code, componentId, name, kind, affectedByLop, calcMethod, amount, percent, percentOfCode, formula }[] }[]} input.segments
 *        the approved salary assignments covering the period (a revision mid-month gives two segments)
 * @param {string[]} input.employedDates  dates in the period on which the person belongs to the entity
 * @param {{ date, payableUnits, statusCode, expectedMinutes, lateMinutes, earlyMinutes, shortMinutes, needsReview }[]} input.days
 * @param {Map<string, number>} input.unpaidLeave  date → unpaid leave units approved on that date
 * @param {(type: string, date: string) => object|null} input.penaltyRule
 * @param {object[]} input.statutory  active statutory rules (with slabs)
 * @param {object|null} input.profile  payroll profile (applicability flags)
 * @param {Map<number, { code: string, name: string }>} input.components  all components of the entity by id
 * @param {object[]} [input.extraLines]  penalty, adjustment and loan lines of the month (Stage 10D)
 */
export function calculatePayroll(input) {
  const { period, setting, segments, employedDates, days, unpaidLeave, penaltyRule, statutory, profile, components } =
    input;
  const periodDates = datesBetween(period.fromDate, period.toDate);
  const periodDays = periodDates.length;
  const lines = [];
  const exceptions = [];
  const blocking = (code, message, detail) => exceptions.push({ code, blocking: true, message, ...(detail ?? {}) });
  const warning = (code, message, detail) => exceptions.push({ code, blocking: false, message, ...(detail ?? {}) });

  if (segments.length === 0) {
    blocking('NO_SALARY', 'No approved salary for this period.');
    return { lines, exceptions, totals: zeroTotals(), periodDays, payableDays: 0, lopDays: 0, snapshot: {} };
  }

  // 1. Full monthly amount of each component, weighted by the days each salary assignment covers.
  const full = new Map();
  for (const seg of segments) {
    const segDays = periodDates.filter((d) => d >= seg.fromDate && d <= seg.toDate).length;
    if (!segDays) continue;
    const weight = segDays / periodDays;
    const { amounts } = calculateStructure(seg.lines, seg.baseAmount);
    for (const line of seg.lines) {
      const entry = full.get(line.code) ?? { ...line, amount: 0 };
      entry.amount += amounts[line.code] * weight;
      full.set(line.code, entry);
    }
  }
  for (const entry of full.values()) entry.amount = round2(entry.amount);
  const earnings = [...full.values()].filter((l) => l.kind === 'EARNING');
  const fullGross = round2(earnings.reduce((s, l) => s + l.amount, 0));
  const lopBase = earnings.filter((l) => l.affectedByLop).reduce((s, l) => s + l.amount, 0);

  // 2. Daily rate (decision 2: calendar days by default).
  const byDate = new Map(days.map((d) => [d.date, d]));
  let divisor = periodDays;
  if (setting.divisorMethod === 'FIXED_DAYS') divisor = setting.fixedDivisor;
  if (setting.divisorMethod === 'WORKING_DAYS') {
    const working = periodDates.filter((d) => byDate.has(d) && !NON_WORKING.includes(byDate.get(d).statusCode)).length;
    divisor = working || periodDays;
  }
  const lopRate = lopBase / divisor;
  const grossRate = fullGross / divisor;

  // 3. Loss of pay from the stored payable units (row 154: unpaid leave; paid leave is never deducted).
  const employed = new Set(employedDates);
  const lop = { ABSENT: [], UNPAID_LEAVE: [], UNPAID_HOLIDAY: [], NOT_EMPLOYED: [] };
  const missing = [];
  const review = [];
  for (const date of periodDates) {
    if (!employed.has(date)) {
      lop.NOT_EMPLOYED.push({ date, units: divisor / periodDays });
      continue;
    }
    const day = byDate.get(date);
    if (!day) {
      missing.push(date);
      continue;
    }
    if (day.needsReview) review.push(date);
    let lost = Math.max(0, 1 - Number(day.payableUnits));
    if (!lost) continue;
    const leave = Math.min(lost, unpaidLeave.get(date) ?? 0);
    if (leave) {
      lop.UNPAID_LEAVE.push({ date, units: leave });
      lost -= leave;
    }
    if (lost) lop[day.statusCode === 'HOLIDAY' ? 'UNPAID_HOLIDAY' : 'ABSENT'].push({ date, units: lost });
  }
  if (missing.length) {
    blocking('MISSING_ATTENDANCE', `${missing.length} day(s) have no attendance result; they are not deducted.`, {
      dates: missing,
    });
  }
  if (review.length)
    blocking('NEEDS_REVIEW', `${review.length} attendance day(s) still need review.`, { dates: review });

  let lopUnits = 0;
  for (const [category, entries] of Object.entries(lop)) {
    const total = units(entries.reduce((s, e) => s + e.units, 0));
    if (!total) continue;
    lopUnits += total;
    const amount = round2(Math.min(total, divisor) * lopRate);
    if (amount > 0) {
      lines.push({
        lineType: 'DEDUCTION',
        sourceType: 'LOP',
        sourceRef: category,
        componentId: null,
        label: `${LOP_LABELS[category]} (${fmtDays(total)})`,
        amount,
        basis: {
          days: entries.map((e) => ({ date: e.date, units: units(e.units) })),
          dailyRate: round2(lopRate),
          divisor,
        },
      });
    }
  }
  lopUnits = Math.min(units(lopUnits), divisor);
  const earnedFactor = Math.max(0, 1 - lopUnits / divisor);
  const earned = new Map([...full.values()].map((l) => [l.code, l.affectedByLop ? l.amount * earnedFactor : l.amount]));

  // 4. The structure's own lines at their full monthly amount.
  const typeOf = { EARNING: 'EARNING', DEDUCTION: 'DEDUCTION', EMPLOYER_CONTRIBUTION: 'EMPLOYER' };
  for (const l of full.values()) {
    if (l.amount <= 0) continue;
    lines.push({
      lineType: typeOf[l.kind],
      sourceType: 'STRUCTURE',
      sourceRef: l.code,
      componentId: l.componentId,
      label: l.name,
      amount: l.amount,
      basis: null,
    });
  }

  // 5. Attendance penalties from the minutes attendance stored (row 153), once per type and month.
  for (const type of ['LATE', 'EARLY', 'SHORT_HOURS']) {
    const occurrences = periodDates
      .filter((d) => employed.has(d) && byDate.has(d) && byDate.get(d)[MINUTES_FIELD[type]] > 0)
      .map((d) => ({ date: d, minutes: byDate.get(d)[MINUTES_FIELD[type]], expected: byDate.get(d).expectedMinutes }));
    let count = 0;
    let counted = 0;
    let amount = 0;
    const charged = [];
    for (const o of occurrences) {
      const rule = penaltyRule(type, o.date);
      count += 1;
      if (!rule || rule.method === 'NONE' || count <= (rule.freeOccurrences ?? 0)) continue;
      let cost = 0;
      if (rule.method === 'PER_MINUTE') {
        const rate = rule.value ?? grossRate / (o.expected || 480);
        cost = o.minutes * rate;
      } else if (rule.method === 'FIXED_PER_DAY') {
        cost = Number(rule.value ?? 0);
      } else {
        counted += 1;
        if (counted % rule.afterN === 0) cost = (rule.method === 'HALF_DAY_AFTER_N' ? 0.5 : 1) * grossRate;
      }
      if (cost > 0) {
        amount += cost;
        charged.push({ date: o.date, minutes: o.minutes, amount: round2(cost) });
      }
    }
    amount = round2(amount);
    if (amount > 0) {
      lines.push({
        lineType: 'DEDUCTION',
        sourceType: 'ATTENDANCE_PENALTY',
        sourceRef: type,
        componentId: null,
        label: `${PENALTY_LABELS[type]} (${occurrences.length} time${occurrences.length === 1 ? '' : 's'})`,
        amount,
        basis: { occurrences: occurrences.map((o) => ({ date: o.date, minutes: o.minutes })), charged },
      });
    }
  }

  // 6. Statutory deductions and employer contributions (row 146), on earned amounts.
  const earnedGross = round2(earnings.reduce((s, l) => s + earned.get(l.code), 0));
  const codeById = new Map([...full.values()].map((l) => [Number(l.componentId), l.code]));
  for (const rule of statutory) {
    const flag = PROFILE_FLAG[rule.ruleType];
    if (flag && !profile?.[flag]) continue;
    if (rule.eligibilityMaxGross != null && fullGross > rule.eligibilityMaxGross) continue;
    const ref = `${rule.ruleType}:${rule.id}`;
    const deduction = components.get(Number(rule.deductionComponentId));
    if (rule.slabs?.length) {
      const month = rule.slabs.filter((s) => s.month === period.monthNumber);
      const pool = month.length ? month : rule.slabs.filter((s) => s.month == null);
      const slab = pool.find((s) => earnedGross >= s.fromAmount && (s.toAmount == null || earnedGross <= s.toAmount));
      const amount = round2(slab?.amount ?? 0);
      if (amount > 0) {
        lines.push({
          lineType: 'DEDUCTION',
          sourceType: 'STATUTORY',
          sourceRef: `${ref}:EE`,
          componentId: Number(rule.deductionComponentId),
          label: deduction?.name ?? rule.name,
          amount,
          basis: { rule: rule.name, gross: earnedGross, slab },
        });
      }
      continue;
    }
    let base = (rule.baseComponentIds ?? []).reduce((s, id) => s + (earned.get(codeById.get(Number(id))) ?? 0), 0);
    if (rule.baseCeiling != null) base = Math.min(base, rule.baseCeiling);
    base = round2(base);
    const basis = { rule: rule.name, base, ceiling: rule.baseCeiling };
    const ee = round2((base * (rule.employeeRate ?? 0)) / 100);
    const er = round2((base * (rule.employerRate ?? 0)) / 100);
    if (ee > 0) {
      lines.push({
        lineType: 'DEDUCTION',
        sourceType: 'STATUTORY',
        sourceRef: `${ref}:EE`,
        componentId: Number(rule.deductionComponentId),
        label: deduction?.name ?? rule.name,
        amount: ee,
        basis: { ...basis, rate: rule.employeeRate },
      });
    }
    if (er > 0 && rule.employerComponentId) {
      lines.push({
        lineType: 'EMPLOYER',
        sourceType: 'STATUTORY',
        sourceRef: `${ref}:ER`,
        componentId: Number(rule.employerComponentId),
        label: components.get(Number(rule.employerComponentId))?.name ?? `${rule.name} (employer)`,
        amount: er,
        basis: { ...basis, rate: rule.employerRate },
      });
    }
  }
  if (!profile && statutory.some((r) => PROFILE_FLAG[r.ruleType])) {
    warning('NO_PAYROLL_PROFILE', 'No payroll profile: PF, ESIC and Professional tax are not applied.');
  }

  // 7. Approved penalties, adjustments and loan instalments (Stage 10D), each once by its source.
  for (const extra of input.extraLines ?? []) lines.push(extra);

  // 8. Totals and rounding.
  const sum = (type) => round2(lines.filter((l) => l.lineType === type).reduce((s, l) => s + l.amount, 0));
  const gross = sum('EARNING');
  const deductions = sum('DEDUCTION');
  let net = round2(gross - deductions);
  let rounding = 0;
  if (setting.rounding === 'NEAREST_RUPEE') {
    const rounded = Math.round(net);
    rounding = round2(rounded - net);
    net = rounded;
  }
  if (net < 0) blocking('NEGATIVE_NET', 'Deductions are more than the earnings.');
  const employedDays = periodDates.filter((d) => employed.has(d)).length;
  const lostDays = Object.entries(lop)
    .filter(([k]) => k !== 'NOT_EMPLOYED')
    .reduce((s, [, list]) => s + list.reduce((t, e) => t + e.units, 0), 0);
  return {
    lines,
    exceptions,
    totals: { gross, deductions, employer: sum('EMPLOYER'), net, rounding },
    periodDays,
    payableDays: units(employedDays - lostDays),
    lopDays: lopUnits,
    snapshot: {
      divisor,
      divisorMethod: setting.divisorMethod,
      fullGross,
      earnedGross,
      dailyRate: round2(lopRate),
      rounding,
      segments: segments.map((s) => ({
        assignmentId: s.assignmentId,
        fromDate: s.fromDate,
        toDate: s.toDate,
        baseAmount: s.baseAmount,
        lines: s.lines,
      })),
    },
  };
}

function zeroTotals() {
  return { gross: 0, deductions: 0, employer: 0, net: 0, rounding: 0 };
}
