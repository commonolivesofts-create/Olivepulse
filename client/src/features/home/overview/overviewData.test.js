import { describe, expect, it } from 'vitest';
import { monthGrid } from '../../../components/ui/calendarGrid.js';
import { greetingFor } from '../../../components/ui/greeting.js';
import {
  addDaysIso,
  dailyRates,
  daysUntil,
  leaveForPanel,
  monthBounds,
  pct,
  presenceParts,
  shareText,
  shiftMonth,
  taskGroups,
} from './overviewData.js';

describe('overview dashboard helpers', () => {
  it('splits today into parts that add up to the headcount', () => {
    const hr = {
      people: { active: 48 },
      today: {
        recorded: 46,
        present: 40,
        halfDay: 2,
        absent: 1,
        onLeave: 2,
        late: 3,
        missingPunch: 1,
        pendingReview: 0,
      },
    };
    const p = presenceParts(hr);
    expect(p).toEqual({ onTime: 39, late: 3, leave: 2, absent: 1, review: 1, notRecorded: 2 });
    expect(Object.values(p).reduce((a, b) => a + b, 0)).toBe(48);
  });

  it('works out daily rates up to today and skips days off', () => {
    const byDate = [
      { date: '2026-12-01', working: 10, present: Array(9).fill(1) },
      { date: '2026-12-02', working: 0, present: [] },
      { date: '2026-12-03', working: 10, present: Array(10).fill(1) },
    ];
    expect(dailyRates(byDate, '2026-12-02').map((r) => r.rate)).toEqual([90, null]);
  });

  it('groups task statuses for the donut', () => {
    const groups = taskGroups({ COMPLETED: 12, IN_PROGRESS: 7, TODO: 4, BLOCKED: 1 });
    expect(Object.fromEntries(groups.map((g) => [g.key, g.value]))).toEqual({
      completed: 12,
      progress: 7,
      review: 0,
      todo: 4,
      blocked: 1,
    });
  });

  it('lists pending leave first, then upcoming approved, never past or rejected', () => {
    const rows = [
      { id: 1, status: 'APPROVED', fromDate: '2026-12-03', toDate: '2026-12-04' },
      { id: 2, status: 'PENDING', fromDate: '2026-12-10', toDate: '2026-12-10' },
      { id: 3, status: 'APPROVED', fromDate: '2026-11-01', toDate: '2026-11-02' },
      { id: 4, status: 'REJECTED', fromDate: '2026-12-05', toDate: '2026-12-05' },
    ];
    expect(leaveForPanel(rows, '2026-12-01').map((r) => r.id)).toEqual([2, 1]);
  });

  it('handles dates, months and shares', () => {
    expect(addDaysIso('2026-12-31', 1)).toBe('2027-01-01');
    expect(monthBounds(2028, 2)).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(pct(42, 48)).toBe(88);
    expect(pct(1, 0)).toBeNull();
    expect(shareText(42, 48)).toBe('87.5%');
    const now = new Date(2026, 11, 1, 22, 0);
    expect(daysUntil(new Date(2026, 11, 2, 9, 0).toISOString(), now)).toBe(1);
  });

  it('builds a Monday-first month grid and greets by the hour', () => {
    const cells = monthGrid(2026, 12);
    expect(cells[0]).toEqual({ date: '2026-11-30', day: 30, inMonth: false });
    expect(cells.filter((c) => c.inMonth)).toHaveLength(31);
    expect(cells.length % 7).toBe(0);
    expect([greetingFor(8), greetingFor(13), greetingFor(19)]).toEqual([
      'Good morning',
      'Good afternoon',
      'Good evening',
    ]);
  });
});
