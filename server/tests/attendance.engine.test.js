import { describe, expect, it } from 'vitest';
import { calculateDay, pairPunches } from '../src/modules/hrms/attendanceEngine.js';

/**
 * The attendance calculation on its own (spreadsheet rows 50–54, 88–94). Times are India time (UTC+05:30) written
 * as UTC instants: 09:00 IST = 03:30Z.
 */
const IST = (date, time) => {
  const [h, m] = time.split(':').map(Number);
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCMinutes(h * 60 + m - 330);
  return d.toISOString();
};
const DAY_SHIFT = {
  dayType: 'WORKDAY',
  holiday: null,
  timing: {
    startAt: IST('2026-12-07', '09:00'),
    endAt: IST('2026-12-07', '17:30'),
    breakMinutes: 30,
    expectedMinutes: 480,
    minMinutes: 420,
  },
};
const POLICY = {
  method: 'FIRST_LAST',
  breakMethod: 'FIXED',
  fullDayMinutes: null,
  halfDayMinutes: null,
  maxBreakMinutes: null,
  graceInMinutes: 10,
  graceOutMinutes: 5,
  overnightWindowMinutes: 240,
};
const punch = (time, type = 'UNKNOWN', date = '2026-12-07') => ({ at: IST(date, time), type });
const calc = (punches, overrides = {}) =>
  calculateDay({ day: overrides.day ?? DAY_SHIFT, policy: { ...POLICY, ...overrides.policy }, punches });

describe('first IN / last OUT (row 88)', () => {
  it('a normal full day', () => {
    const r = calc([punch('08:55'), punch('12:00'), punch('17:35')]);
    expect(r).toMatchObject({
      statusCode: 'PRESENT',
      payableUnits: 1,
      workedMinutes: 490, // 08:55–17:35 = 520, minus the 30-minute fixed break
      breakMinutes: 30,
      lateMinutes: 0,
      earlyMinutes: 0,
      shortMinutes: 0,
      needsReview: false,
    });
  });

  it('a single punch is never a complete day', () => {
    const r = calc([punch('09:02')]);
    expect(r).toMatchObject({ statusCode: 'MISSING_PUNCH', workedMinutes: 0, payableUnits: 0, needsReview: true });
    expect(r.reviewReason).toMatch(/Only one punch/);
  });

  it('no punches on a workday = absent', () => {
    expect(calc([])).toMatchObject({ statusCode: 'ABSENT', payableUnits: 0, shortMinutes: 0, needsReview: false });
  });
});

describe('grace and late / early (rows 53, 93)', () => {
  it('within grace: actual minutes kept, none count', () => {
    const r = calc([punch('09:08'), punch('17:28')]);
    expect(r).toMatchObject({ lateMinutes: 8, lateApplicableMinutes: 0, earlyMinutes: 2, earlyApplicableMinutes: 0 });
  });

  it('beyond grace: all the minutes count', () => {
    const r = calc([punch('09:25'), punch('17:00')]);
    expect(r).toMatchObject({
      lateMinutes: 25,
      lateApplicableMinutes: 25,
      earlyMinutes: 30,
      earlyApplicableMinutes: 30,
    });
    expect(r.shortMinutes).toBe(480 - (455 - 30));
  });
});

describe('thresholds (row 51)', () => {
  it('uses the shift minimum when the policy leaves them empty: 420 full, 210 half', () => {
    expect(calc([punch('09:00'), punch('16:30')]).statusCode).toBe('PRESENT'); // 450 − 30 = 420
    expect(calc([punch('09:00'), punch('16:29')]).statusCode).toBe('HALF_DAY');
    expect(calc([punch('09:00'), punch('13:00')]).statusCode).toBe('HALF_DAY'); // 240 − 30 = 210
    expect(calc([punch('09:00'), punch('12:30')]).statusCode).toBe('ABSENT'); // 210 − 30 = 180
  });

  it('policy thresholds win over the shift', () => {
    const policy = { fullDayMinutes: 480, halfDayMinutes: 240 };
    expect(calc([punch('09:00'), punch('17:30')], { policy }).statusCode).toBe('PRESENT');
    expect(calc([punch('09:00'), punch('13:30')], { policy }).statusCode).toBe('HALF_DAY'); // 270 − 30 = 240
    expect(calc([punch('09:00'), punch('13:00')], { policy })).toMatchObject({ statusCode: 'ABSENT', payableUnits: 0 });
  });
});

describe('IN/OUT pairs and breaks (rows 52, 89)', () => {
  const pairs = { method: 'PAIRS', breakMethod: 'ACTUAL' };
  it('actual breaks are the gaps between pairs, deducted once', () => {
    const r = calc([punch('09:00', 'IN'), punch('13:00', 'OUT'), punch('13:45', 'IN'), punch('17:30', 'OUT')], {
      policy: pairs,
    });
    expect(r).toMatchObject({ statusCode: 'PRESENT', workedMinutes: 465, breakMinutes: 45, needsReview: false });
  });

  it('a fixed break with pairs uses the span minus the scheduled break, not both', () => {
    const r = calc([punch('09:00', 'IN'), punch('13:00', 'OUT'), punch('13:45', 'IN'), punch('17:30', 'OUT')], {
      policy: { method: 'PAIRS', breakMethod: 'FIXED' },
    });
    expect(r).toMatchObject({ workedMinutes: 480, breakMinutes: 30 });
  });

  it('flags a break longer than allowed', () => {
    const r = calc([punch('09:00', 'IN'), punch('12:00', 'OUT'), punch('14:00', 'IN'), punch('18:00', 'OUT')], {
      policy: { ...pairs, maxBreakMinutes: 60 },
    });
    expect(r.needsReview).toBe(true);
    expect(r.reviewReason).toMatch(/120 minutes/);
  });

  it('an unpaired punch makes a missing punch, with no hours', () => {
    const r = calc([punch('09:00', 'IN'), punch('13:00', 'OUT'), punch('13:45', 'IN')], { policy: pairs });
    expect(r).toMatchObject({ statusCode: 'MISSING_PUNCH', workedMinutes: 0, needsReview: true });
    expect(r.reviewReason).toMatch(/IN punch without an OUT/);
  });

  it('unknown punch types are paired in order but flagged', () => {
    const { pairs: p, problems, unpaired } = pairPunches([punch('09:00'), punch('17:30')].map((x) => ({ ...x })));
    expect(p).toHaveLength(1);
    expect(unpaired).toBe(false);
    expect(problems[0]).toMatch(/no IN\/OUT type/);
  });
});

describe('overnight shift (rows 54, 91)', () => {
  const NIGHT = {
    dayType: 'WORKDAY',
    holiday: null,
    timing: {
      startAt: IST('2026-12-07', '22:00'),
      endAt: IST('2026-12-08', '06:00'),
      breakMinutes: 30,
      expectedMinutes: 450,
      minMinutes: 420,
    },
  };
  it('punches after midnight belong to the start date; no calendar split', () => {
    const r = calc([punch('21:55', 'IN'), punch('06:05', 'OUT', '2026-12-08')], { day: NIGHT });
    expect(r).toMatchObject({ statusCode: 'PRESENT', workedMinutes: 460, lateMinutes: 0, earlyMinutes: 0 });
    expect(r.effectiveOutAt).toBe(IST('2026-12-08', '06:05'));
  });

  it('a punch far outside the shift is flagged', () => {
    const r = calc([punch('09:00'), punch('06:00', 'UNKNOWN', '2026-12-08')], { day: NIGHT });
    expect(r.needsReview).toBe(true);
    expect(r.reviewReason).toMatch(/far outside/);
  });
});

describe('days that are not workdays', () => {
  it('holiday and weekly off keep their status; worked time is still recorded', () => {
    const holiday = calc([punch('10:00'), punch('14:00')], {
      day: { dayType: 'HOLIDAY', timing: null, holiday: { isPaid: true } },
    });
    expect(holiday).toMatchObject({ statusCode: 'HOLIDAY', payableUnits: 1, workedMinutes: 240, expectedMinutes: 0 });
    const unpaid = calc([], { day: { dayType: 'HOLIDAY', timing: null, holiday: { isPaid: false } } });
    expect(unpaid.payableUnits).toBe(0);
    expect(calc([], { day: { dayType: 'WEEK_OFF', timing: null, holiday: null } }).statusCode).toBe('WEEK_OFF');
  });

  it('no shift = pending review', () => {
    const r = calc([], { day: { dayType: 'NO_SHIFT', timing: null, holiday: null } });
    expect(r).toMatchObject({ statusCode: 'PENDING', needsReview: true });
  });
});
