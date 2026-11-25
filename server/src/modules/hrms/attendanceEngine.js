/**
 * The attendance calculation (spreadsheet rows 50–54, 88–94). Pure: no database, no clock, so every rule can be
 * tested on its own. It turns one employee-day — the resolved schedule, the policy values and the punches that
 * belong to that attendance date — into the day's result.
 *
 * Rules kept here, in one place:
 * - Real instants only (UTC Date / ISO strings); never 'HH:MM' arithmetic (rows 54, 92).
 * - One punch never makes a complete day (row 88); unpaired or ambiguous punches are flagged, not guessed (row 89).
 * - Breaks are deducted once: FIXED = the scheduled break from the span; ACTUAL = the gaps between pairs (row 52).
 * - Late / early are stored as actual minutes and as minutes that count after grace (row 53).
 * - Missing punches never produce working hours to pay or deduct (row 90): status MISSING_PUNCH, needs review.
 */

const MINUTE = 60000;
const diffMinutes = (from, to) => Math.round((new Date(to).getTime() - new Date(from).getTime()) / MINUTE);

/**
 * Pairs punches for the PAIRS method. A punch of type UNKNOWN takes the side expected at that point, and the day is
 * flagged so a person checks it (the device code was not trusted to say IN or OUT).
 */
export function pairPunches(punches) {
  const pairs = [];
  const problems = [];
  let open = null;
  let guessed = false;
  for (const punch of punches) {
    let type = punch.type;
    if (type === 'UNKNOWN') {
      type = open ? 'OUT' : 'IN';
      guessed = true;
    }
    if (type === 'IN') {
      if (open) problems.push('Two IN punches in a row.');
      else open = punch;
    } else if (open) {
      pairs.push({ in: open.at, out: punch.at });
      open = null;
    } else {
      problems.push('An OUT punch without an IN before it.');
    }
  }
  if (open) problems.push('An IN punch without an OUT after it.');
  if (guessed) problems.push('Some punches had no IN/OUT type; they were paired in time order.');
  return { pairs, problems, unpaired: problems.some((p) => !p.startsWith('Some punches')) };
}

/**
 * Thresholds that apply: the policy's own, or the day's from the shift (full day = minimum minutes, half day = half).
 */
export function thresholds(policy, timing) {
  const full = policy.fullDayMinutes ?? timing?.minMinutes ?? 0;
  const half = policy.halfDayMinutes ?? Math.floor(full / 2);
  return { full, half: Math.min(half, full) };
}

/**
 * @param {{
 *   day: { dayType: 'WORKDAY'|'WEEK_OFF'|'HOLIDAY'|'NO_SHIFT', timing: null | { startAt: string, endAt: string,
 *          breakMinutes: number, expectedMinutes: number, minMinutes: number }, holiday: null | { isPaid: boolean } },
 *   policy: { method: 'FIRST_LAST'|'PAIRS', breakMethod: 'FIXED'|'ACTUAL', fullDayMinutes: number|null,
 *             halfDayMinutes: number|null, maxBreakMinutes: number|null, graceInMinutes: number,
 *             graceOutMinutes: number, overnightWindowMinutes: number },
 *   punches: { at: string|Date, type: 'IN'|'OUT'|'UNKNOWN' }[],
 *   leave?: null | { units: number, part: 'FULL'|'FIRST_HALF'|'SECOND_HALF', isPaid: boolean, requestNo?: string },
 * }} input
 *
 * Approved leave (Stage 8D, row 118): a full day of leave makes the day LEAVE (paid 1 or unpaid 0, no absence or
 * lateness); half a day of leave halves the work expected of that day, the leave half adds 0.5 when paid, and the
 * half on leave is not checked for lateness (first half) or leaving early (second half).
 */
export function calculateDay({ day, policy, punches, leave = null }) {
  const fullLeave = Boolean(leave && leave.units >= 1);
  const halfLeave = Boolean(leave && leave.units > 0 && leave.units < 1);
  const leavePay = leave ? (leave.paidUnits ?? (leave.isPaid ? Math.min(1, leave.units) : 0)) : 0;
  const sorted = punches
    .map((p) => ({ ...p, at: new Date(p.at).toISOString() }))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const timing = day.dayType === 'WORKDAY' ? day.timing : null;
  const reasons = [];

  // Which punches are inside the day's window (row 91): an unexpected time is shown, not silently used or dropped.
  if (timing && sorted.length > 0) {
    const windowStart = new Date(timing.startAt).getTime() - policy.overnightWindowMinutes * MINUTE;
    const windowEnd = new Date(timing.endAt).getTime() + policy.overnightWindowMinutes * MINUTE;
    if (sorted.some((p) => new Date(p.at).getTime() < windowStart || new Date(p.at).getTime() > windowEnd)) {
      reasons.push('A punch is far outside the shift hours.');
    }
  }

  let inAt = null;
  let outAt = null;
  let worked = 0;
  let breakMinutes = 0;
  let missing = false;
  const scheduledBreak = timing?.breakMinutes ?? 0;

  if (sorted.length === 1) {
    missing = true;
    reasons.push('Only one punch: IN or OUT is missing.');
    if (sorted[0].type === 'OUT') outAt = sorted[0].at;
    else inAt = sorted[0].at;
  } else if (sorted.length > 1) {
    if (policy.method === 'FIRST_LAST') {
      inAt = sorted[0].at;
      outAt = sorted[sorted.length - 1].at;
      breakMinutes = Math.min(scheduledBreak, diffMinutes(inAt, outAt));
      worked = diffMinutes(inAt, outAt) - breakMinutes;
    } else {
      const { pairs, problems, unpaired } = pairPunches(sorted);
      reasons.push(...problems);
      if (pairs.length === 0) {
        missing = true;
      } else {
        inAt = pairs[0].in;
        outAt = pairs[pairs.length - 1].out;
        const inPairs = pairs.reduce((sum, p) => sum + diffMinutes(p.in, p.out), 0);
        const span = diffMinutes(inAt, outAt);
        if (policy.breakMethod === 'ACTUAL') {
          breakMinutes = span - inPairs;
          worked = inPairs;
          if (policy.maxBreakMinutes != null && breakMinutes > policy.maxBreakMinutes) {
            reasons.push(`Breaks took ${breakMinutes} minutes, more than the allowed ${policy.maxBreakMinutes}.`);
          }
        } else {
          breakMinutes = Math.min(scheduledBreak, span);
          worked = span - breakMinutes;
        }
      }
      if (unpaired) missing = true;
    }
  }

  // Late / early only against a scheduled workday, with both actual and after-grace minutes (row 93).
  let late = 0;
  let early = 0;
  const skipLate = fullLeave || (halfLeave && leave.part === 'FIRST_HALF');
  const skipEarly = fullLeave || (halfLeave && leave.part === 'SECOND_HALF');
  if (timing && inAt && !skipLate) late = Math.max(0, diffMinutes(timing.startAt, inAt));
  if (timing && outAt && !missing && !skipEarly) early = Math.max(0, diffMinutes(outAt, timing.endAt));
  const lateApplicable = late > policy.graceInMinutes ? late : 0;
  const earlyApplicable = early > policy.graceOutMinutes ? early : 0;

  const scheduledExpected = timing?.expectedMinutes ?? 0;
  const expected = fullLeave ? 0 : halfLeave ? Math.round(scheduledExpected / 2) : scheduledExpected;
  let status;
  let payable;
  if (fullLeave) {
    status = 'LEAVE';
    payable = leavePay;
    if (sorted.length > 0) reasons.push('There are punches on a day of approved leave.');
  } else if (day.dayType === 'HOLIDAY') {
    status = 'HOLIDAY';
    payable = day.holiday?.isPaid === false ? 0 : 1;
  } else if (day.dayType === 'WEEK_OFF') {
    status = 'WEEK_OFF';
    payable = 1;
  } else if (day.dayType === 'NO_SHIFT') {
    status = 'PENDING';
    payable = 0;
    reasons.unshift('No shift applies to this day.');
  } else if (sorted.length === 0) {
    // With half a day of leave, the other half was not worked.
    status = 'ABSENT';
    payable = halfLeave ? leavePay : 0;
  } else if (missing) {
    status = 'MISSING_PUNCH';
    payable = 0;
  } else if (halfLeave) {
    // The working half needs the half-day minutes; the leave half is paid by the leave.
    const { half } = thresholds(policy, timing);
    if (worked >= half) {
      status = 'PRESENT';
      payable = 0.5 + leavePay;
    } else {
      status = 'ABSENT';
      payable = leavePay;
    }
  } else {
    const { full, half } = thresholds(policy, timing);
    if (worked >= full) {
      status = 'PRESENT';
      payable = 1;
    } else if (worked >= half) {
      status = 'HALF_DAY';
      payable = 0.5;
    } else {
      status = 'ABSENT';
      payable = 0;
    }
  }

  // Incomplete observations never produce hours to pay or deduct (row 90).
  if (missing) worked = 0;
  const workday = day.dayType === 'WORKDAY';
  return {
    statusCode: status,
    payableUnits: payable,
    effectiveInAt: inAt,
    effectiveOutAt: outAt,
    breakMinutes: missing ? 0 : Math.max(0, breakMinutes),
    expectedMinutes: workday ? expected : 0,
    leave: leave
      ? { units: leave.units, part: leave.part, isPaid: leave.isPaid, requestNo: leave.requestNo ?? null }
      : null,
    workedMinutes: Math.max(0, worked),
    lateMinutes: late,
    lateApplicableMinutes: lateApplicable,
    earlyMinutes: early,
    earlyApplicableMinutes: earlyApplicable,
    shortMinutes: workday && !missing && !fullLeave && sorted.length > 0 ? Math.max(0, expected - worked) : 0,
    needsReview: missing || status === 'PENDING' || reasons.length > 0,
    reviewReason: reasons.length > 0 ? reasons.join(' ') : null,
  };
}
